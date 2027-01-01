/** ブラウザで pdf.js を読み込み、PDF を開く・ページを画像にする。 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfPasswordError, required } from '../errors';
import { fitScale, releaseCanvas } from './canvas';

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
  const task = lib.getDocument({
    data,
    // 和文フォントを埋め込んでいない PDF の文字を正しく読むための対応表
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  });
  try {
    return await task.promise;
  } catch (err) {
    // 開けなかったときは、呼び出した側に文書が渡らない。読み込みのために確保したものは、ここで返す
    void task.destroy().catch(() => {});
    if (err instanceof Error && err.name === 'PasswordException') throw new PdfPasswordError();
    throw err;
  }
}

/** 画像を描く命令の番号。ページに画像が貼ってあるかを調べるのに使う。 */
export async function imageOps(): Promise<Set<number>> {
  const { OPS } = await required(loadPdfJs());
  return new Set(
    Object.entries(OPS)
      .filter(([name]) => /^paint.*Image/.test(name))
      .map(([, fn]) => fn as number),
  );
}

/** 文字認識にかけるために、ページを画像にする。返す scale は PDF の 1pt あたりのピクセル数。 */
export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  const page = await doc.getPage(pageNumber);
  const canvas = document.createElement('canvas');
  try {
    const base = page.getViewport({ scale: 1 });
    // 大判のページは、canvas に確保できる大きさに収まるところまで倍率を下げる
    const scale = fitScale(base.width, base.height, Math.min(3, Math.max(1.5, 2200 / base.width)));
    const viewport = page.getViewport({ scale });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return { canvas, scale };
  } catch (err) {
    // 描けなかったときは、呼び出した側に canvas が渡らないので、ここで返す
    releaseCanvas(canvas);
    throw err;
  } finally {
    page.cleanup();
  }
}
