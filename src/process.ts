/** 渡されたファイルを読み、文章の復元に使える形にする。 */
import { extractPdf } from './adapters/pdf';
import type { PageInput } from './core/types';
import { UnsupportedFileError } from './errors';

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

/** 文字認識の進みぐあいを、画面に出す形にして知らせる。 */
function ocrStatus(base: Extract<LoadStatus, { kind: 'ocr' }>, onStatus: (status: LoadStatus) => void) {
  return (ratio: number, status: string) => {
    if (status === 'recognizing text') onStatus({ ...base, ratio });
    else if (status === 'loading model') onStatus({ ...base, preparing: true, download: ratio });
    else onStatus({ ...base, preparing: true });
  };
}

export async function loadFile(file: File, onStatus: (status: LoadStatus) => void): Promise<LoadedFile> {
  if (isPdf(file)) {
    onStatus({ kind: 'reading', name: file.name });
    const { openPdf, renderPdfPage } = await import('./adapters/pdfBrowser');
    const doc = await openPdf(await file.arrayBuffer());
    try {
      const { pages, imagePages } = await extractPdf(doc, (done, total) =>
        onStatus({ kind: 'reading', name: file.name, page: done, total }),
      );
      if (imagePages.length) {
        // テキストを持たないページ（スキャンした紙など）は、画像にして文字認識する
        const { recognize } = await import('./adapters/ocr');
        for (let i = 0; i < imagePages.length; i++) {
          const n = imagePages[i];
          const base = { kind: 'ocr', name: file.name, page: n, index: i + 1, count: imagePages.length } as const;
          onStatus(base);
          const { canvas, scale } = await renderPdfPage(doc, n);
          pages[n - 1] = await recognize(canvas, scale, ocrStatus(base, onStatus));
        }
      }
      return { name: file.name, kind: 'pdf', pages, ocrPages: imagePages.length };
    } finally {
      void doc.loadingTask.destroy();
    }
  }

  if (isImage(file)) {
    const base = { kind: 'ocr', name: file.name } as const;
    onStatus(base);
    const { imageToCanvas, recognize } = await import('./adapters/ocr');
    let canvas: HTMLCanvasElement;
    try {
      canvas = await imageToCanvas(file);
    } catch {
      throw new UnsupportedFileError('image');
    }
    const page = await recognize(canvas, 1, ocrStatus(base, onStatus));
    return { name: file.name, kind: 'image', pages: [page], ocrPages: 1 };
  }

  if (isText(file)) {
    return { name: file.name, kind: 'text', pages: [], text: await file.text(), ocrPages: 0 };
  }

  throw new UnsupportedFileError('format');
}
