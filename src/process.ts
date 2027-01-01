/** 渡されたファイルを読み、文章の復元に使える形にする。 */
import { releaseCanvas } from './adapters/canvas';
import { extractPdf } from './adapters/pdf';
import { decodeText } from './core/encoding';
import type { PageInput } from './core/types';
import { required, UnsupportedFileError } from './errors';

export interface LoadedFile {
  name: string;
  kind: 'pdf' | 'image' | 'text';
  /** PDF・画像のページ */
  pages: PageInput[];
  /** テキストファイルの中身 */
  text?: string;
  /** 文字認識で読み取ったページ数 */
  ocrPages: number;
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const isImage = (file: File) => file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
const isText = (file: File) => file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);

export function isSupported(file: File): boolean {
  return isPdf(file) || isImage(file) || isText(file);
}

/** 読み込む前に分かる、ファイルの種類。 */
export function kindOf(file: File): LoadedFile['kind'] {
  return isPdf(file) ? 'pdf' : isImage(file) ? 'image' : 'text';
}

/** 読み込みの進みぐあい。文面にするのは画面の側（表示する言語が変わるため）。 */
export type LoadStatus =
  | { kind: 'reading'; name: string; page?: number; total?: number }
  | {
      kind: 'ocr';
      name: string;
      /** PDF のとき：認識しているページと、認識が必要なページのうち何番目か */
      page?: number;
      index?: number;
      count?: number;
      /** 認識の進み（0〜1） */
      ratio?: number;
      /** 認識用データを準備しているところ */
      preparing?: boolean;
      /** 認識用データのダウンロードの進み（0〜1） */
      download?: number;
    };

/** 文字認識がどこまで進んだか。何ページも認識する PDF では、済んだページも数に入れる。 */
function recognized(status: Extract<LoadStatus, { kind: 'ocr' }>): number {
  return status.count ? ((status.index ?? 1) - 1 + (status.ratio ?? 0)) / status.count : (status.ratio ?? 0);
}

/**
 * いまの工程がどこまで進んだか（0〜1）。ファイルの行のバーに出す。分からないあいだは undefined。
 * 読み込みは済んだページの割合、認識用データの準備はダウンロードの割合、文字認識は認識の割合。
 */
export function progressOf(status: LoadStatus | null | undefined): number | undefined {
  if (!status) return undefined;
  if (status.kind === 'reading') return status.total ? (status.page ?? 0) / status.total : undefined;
  if (status.preparing) return status.download;
  return status.count || status.ratio !== undefined ? recognized(status) : undefined;
}

/** PDF のうち、ページを読み込む工程が占める割合。残りは、文字認識（あれば）のぶん。 */
const READING_SHARE = 0.1;

/**
 * そのファイルの仕事のうち、済んだ割合（0〜1）。全体の進みに数える。工程が替わっても、後戻りしない。
 * 認識用データのダウンロードは数えない（初めてのときにしか起きず、認識の途中に挟まることもあるため）。
 */
export function shareOf(status: LoadStatus | null | undefined): number {
  if (!status) return 0;
  if (status.kind === 'reading') return status.total ? (READING_SHARE * (status.page ?? 0)) / status.total : 0;
  // ページの番号があるのは PDF。PDF の文字認識は、読み込みの後に続く
  return status.page === undefined ? recognized(status) : READING_SHARE + (1 - READING_SHARE) * recognized(status);
}

/** 文字認識の進みぐあいを、画面に出す形にして知らせる。 */
export function ocrStatus(base: Extract<LoadStatus, { kind: 'ocr' }>, onStatus: (status: LoadStatus) => void) {
  // 認識の途中で準備に戻っても（足りないデータを取りにいくとき）、そこまでの進みは持っておく
  let ratio: number | undefined;
  return (value: number, status: string) => {
    if (status === 'recognizing text') {
      ratio = value;
      onStatus({ ...base, ratio });
    } else if (status === 'loading model' && value < 1) {
      onStatus({ ...base, ratio, preparing: true, download: value });
    } else {
      // ダウンロードが済んでから認識を始めるまで（データの展開など）は、進みが分からない
      onStatus({ ...base, ratio, preparing: true });
    }
  };
}

const hasText = (page: PageInput) => page.runs.some((run) => run.str.trim() !== '');

/**
 * ファイルを読み込む。signal で中断を知らせると、ページや行の切れ目でやめる（一覧から外されたファイルを、最後まで読み続けないため）。
 */
export async function loadFile(
  file: File,
  onStatus: (status: LoadStatus) => void,
  signal?: AbortSignal,
): Promise<LoadedFile> {
  if (isPdf(file)) {
    onStatus({ kind: 'reading', name: file.name });
    const { imageOps, openPdf, renderPdfPage } = await required(import('./adapters/pdfBrowser'));
    const doc = await openPdf(await file.arrayBuffer());
    try {
      const { pages, imagePages } = await extractPdf(
        doc,
        (done, total) => onStatus({ kind: 'reading', name: file.name, page: done, total }),
        signal,
        await imageOps(),
      );
      let ocrPages = 0;
      if (imagePages.length) {
        // テキストを持たないページ（スキャンした紙など）は、画像にして文字認識する
        const { recognize } = await required(import('./adapters/ocr'));
        for (let i = 0; i < imagePages.length; i++) {
          signal?.throwIfAborted();
          const n = imagePages[i];
          const base = { kind: 'ocr', name: file.name, page: n, index: i + 1, count: imagePages.length } as const;
          onStatus(base);
          const { canvas, scale } = await renderPdfPage(doc, n);
          try {
            const read = await recognize(canvas, scale, ocrStatus(base, onStatus), signal);
            // 何も読み取れなかったときは、PDF から取り出せていた文字（短い題など）を残す
            if (hasText(read) || !hasText(pages[n - 1])) {
              pages[n - 1] = read;
              ocrPages++;
            }
          } finally {
            // ページごとの画像は大きいので、次のページへ進む前に返す
            releaseCanvas(canvas);
          }
        }
      }
      return { name: file.name, kind: 'pdf', pages, ocrPages };
    } finally {
      void doc.loadingTask.destroy();
    }
  }

  if (isImage(file)) {
    const base = { kind: 'ocr', name: file.name } as const;
    onStatus(base);
    const { imageToCanvas, recognize } = await required(import('./adapters/ocr'));
    let canvas: HTMLCanvasElement;
    try {
      canvas = await imageToCanvas(file);
    } catch {
      throw new UnsupportedFileError('image');
    }
    try {
      const page = await recognize(canvas, 1, ocrStatus(base, onStatus), signal);
      return { name: file.name, kind: 'image', pages: [page], ocrPages: 1 };
    } finally {
      releaseCanvas(canvas);
    }
  }

  if (isText(file)) {
    // UTF-8 でないファイル（Shift_JIS など）も、文字コードを見分けて読む
    const text = decodeText(new Uint8Array(await file.arrayBuffer()));
    return { name: file.name, kind: 'text', pages: [], text, ocrPages: 0 };
  }

  throw new UnsupportedFileError('format');
}
