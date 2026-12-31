/** ブラウザで pdf.js を読み込み、PDF を開く・ページを画像にする。 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfPasswordError, required } from '../errors';
import { fitScale } from './canvas';

type PdfJs = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfJs> | null = null;

/** pdf.js は大きいので、PDF が渡されたときに初めて読み込む。 */
function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  })();
  // 取得できなかったときは、次に PDF が渡されたときにもう一度試す
  pdfjsPromise.catch(() => (pdfjsPromise = null));
  return pdfjsPromise;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await required(loadPdfJs());
  const base = `${import.meta.env.BASE_URL}pdfjs/`;
  try {
    return await lib.getDocument({
      data,
      // 和文フォントを埋め込んでいない PDF の文字を正しく読むための対応表
      cMapUrl: `${base}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
    }).promise;
  } catch (err) {
    if (err instanceof Error && err.name === 'PasswordException') throw new PdfPasswordError();
    throw err;
  }
}

/** 文字認識にかけるために、ページを画像にする。返す scale は PDF の 1pt あたりのピクセル数。 */
export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  // 大判のページは、canvas に確保できる大きさに収まるところまで倍率を下げる
  const scale = fitScale(base.width, base.height, Math.min(3, Math.max(1.5, 2200 / base.width)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return { canvas, scale };
}
