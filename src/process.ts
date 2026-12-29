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

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

export async function loadFile(file: File, onStatus: (message: string) => void): Promise<LoadedFile> {
  if (isPdf(file)) {
    onStatus(`${file.name} を読み込んでいます…`);
    const { openPdf, renderPdfPage } = await import('./adapters/pdfBrowser');
    const doc = await openPdf(await file.arrayBuffer());
    try {
      const { pages, imagePages } = await extractPdf(doc, (done, total) =>
        onStatus(`${file.name} を読み込んでいます…（${done} / ${total} ページ）`),
      );
      if (imagePages.length) {
        // テキストを持たないページ（スキャンした紙など）は、画像にして文字認識する
        const { recognize } = await import('./adapters/ocr');
        for (let i = 0; i < imagePages.length; i++) {
          const n = imagePages[i];
          const label = `${file.name} の ${n} ページ目を文字認識しています…（${i + 1} / ${imagePages.length}）`;
          onStatus(label);
          const { canvas, scale } = await renderPdfPage(doc, n);
          pages[n - 1] = await recognize(canvas, scale, (ratio, status) => {
            if (status === 'recognizing text') onStatus(`${label} ${percent(ratio)}`);
            else onStatus(`${label} 認識用データを準備中`);
          });
        }
      }
      return { name: file.name, kind: 'pdf', pages, ocrPages: imagePages.length };
    } finally {
      void doc.loadingTask.destroy();
    }
  }

  if (isImage(file)) {
    const label = `${file.name} を文字認識しています…`;
    onStatus(label);
    const { imageToCanvas, recognize } = await import('./adapters/ocr');
    let canvas: HTMLCanvasElement;
    try {
      canvas = await imageToCanvas(file);
    } catch {
      throw new UnsupportedFileError(`${file.name} を画像として開けませんでした。PNG か JPEG に変換してお試しください。`);
    }
    const page = await recognize(canvas, 1, (ratio, status) => {
      if (status === 'recognizing text') onStatus(`${label} ${percent(ratio)}`);
      else onStatus(`${label} 認識用データを準備中`);
    });
    return { name: file.name, kind: 'image', pages: [page], ocrPages: 1 };
  }

  if (isText(file)) {
    return { name: file.name, kind: 'text', pages: [], text: await file.text(), ocrPages: 0 };
  }

  throw new UnsupportedFileError(`${file.name} は対応していない形式です。PDF・画像・テキストに対応しています。`);
}
