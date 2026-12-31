/** pdf.js の文書から、ページごとの位置つき文字列片を取り出す。ブラウザでも Node でも動く。 */
import type { PageInput, Run } from '../core/types';

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

interface PdfPageLike {
  getViewport(params: { scale: number }): { width: number; height: number; transform: number[] };
  getTextContent(): Promise<{ items: object[] }>;
  cleanup?(): void;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
}

export interface ExtractedPdf {
  pages: PageInput[];
  /** テキスト層がほとんどないページ（スキャン画像など）の番号。1 始まり。 */
  imagePages: number[];
}

function multiply(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

export function runsFromTextItems(items: object[], viewportTransform: number[]): Run[] {
  const runs: Run[] = [];
  for (const item of items as TextItemLike[]) {
    if (typeof item.str !== 'string' || item.str === '' || !item.transform) continue;
    const m = multiply(viewportTransform, item.transform);
    // 斜めや縦に回転した文字（透かしなど）は本文ではないので除く
    const angle = Math.atan2(m[1], m[0]);
    if (Math.abs(angle) > 0.1) continue;
    const size = Math.hypot(m[2], m[3]) || item.height || 0;
    if (size <= 0) continue;
    runs.push({ str: item.str, x: m[4], y: m[5], w: Math.abs(item.width ?? 0), size });
  }
  return runs;
}

export async function extractPdf(
  doc: PdfDocumentLike,
  onProgress?: (done: number, total: number) => void,
  /** 中断の知らせ。ページを 1 つ読むごとに確かめて、来ていたらそこでやめる */
  signal?: AbortSignal,
): Promise<ExtractedPdf> {
  const pages: PageInput[] = [];
  const imagePages: number[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    signal?.throwIfAborted();
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const runs = runsFromTextItems(content.items, viewport.transform);
    const chars = runs.reduce((sum, r) => sum + r.str.trim().length, 0);
    if (chars < 8) imagePages.push(n);
    pages.push({ width: viewport.width, height: viewport.height, runs });
    page.cleanup?.();
    onProgress?.(n, doc.numPages);
  }
  return { pages, imagePages };
}
