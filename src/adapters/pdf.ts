/** pdf.js の文書から、ページごとの位置つき文字列片を取り出す。ブラウザでも Node でも動く。 */
import { isCJK } from '../core/chars';
import { HEADER_ZONE } from '../core/headerFooter';
import type { PageInput, Run } from '../core/types';

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  /** 字の進む向き。縦組みのフォントで置かれた文字列は 'ttb' */
  dir?: string;
}

interface PdfPageLike {
  getViewport(params: { scale: number }): { width: number; height: number; transform: number[] };
  getTextContent(): Promise<{ items: object[] }>;
  /** ページを描く命令の並び（fnArray は、命令の種類の番号） */
  getOperatorList?(): Promise<{ fnArray: ArrayLike<number> }>;
  cleanup?(): void;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
}

export interface ExtractedPdf {
  pages: PageInput[];
  /**
   * 画像にして文字認識で読むページの番号。1 始まり。
   * テキスト層がほとんどないページ（スキャン画像など）と、縦書きのページ。
   * 上下の余白にしか文字がなく、画像が貼ってあるページ（スキャンした紙に、柱やページ番号だけを文字で重ねたもの）も含む。
   */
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

/**
 * 縦書きのページかどうか。
 * 縦書きの文字は、縦組みのフォントで置かれているか、横組みのフォントを下向きに回して置かれている。
 * どちらも、文字の位置から読む順を復元する処理（横書きを前提にしている）には載らない。
 * 縦書きの字が横書きの字より多いページは、画像にして、縦書きに強い文字認識で読む。
 */
export function isVerticalPage(items: object[], viewportTransform: number[]): boolean {
  let vertical = 0;
  let horizontal = 0;
  for (const item of items as TextItemLike[]) {
    if (typeof item.str !== 'string' || !item.transform) continue;
    const chars = Array.from(item.str.replace(/\s/g, ''));
    if (chars.length === 0) continue;
    const m = multiply(viewportTransform, item.transform);
    const angle = Math.atan2(m[1], m[0]);
    if (item.dir === 'ttb') vertical += chars.length;
    // 下向きに回した行。横倒しの表や欧文ではなく、和文のときだけ数える
    else if (Math.abs(angle - Math.PI / 2) <= 0.1) vertical += chars.filter(isCJK).length;
    else if (Math.abs(angle) <= 0.1) horizontal += chars.length;
  }
  return vertical >= 8 && vertical > horizontal;
}

export async function extractPdf(
  doc: PdfDocumentLike,
  onProgress?: (done: number, total: number) => void,
  /** 中断の知らせ。ページを 1 つ読むごとに確かめて、来ていたらそこでやめる */
  signal?: AbortSignal,
  /** 画像を描く命令の番号（pdf.js の OPS から）。渡すと、余白にしか文字のないページに画像があるかを調べる */
  imageOps?: ReadonlySet<number>,
): Promise<ExtractedPdf> {
  const pages: PageInput[] = [];
  const imagePages: number[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    signal?.throwIfAborted();
    const page = await doc.getPage(n);
    try {
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const runs = runsFromTextItems(content.items, viewport.transform);
      const chars = runs.reduce((sum, r) => sum + r.str.trim().length, 0);
      if (chars < 8 || isVerticalPage(content.items, viewport.transform)) imagePages.push(n);
      else if (imageOps && (await isScanWithHeader(page, runs, viewport.height, imageOps))) imagePages.push(n);
      pages.push({ width: viewport.width, height: viewport.height, runs });
    } finally {
      // 途中で失敗しても、ページのために確保したものは返す
      page.cleanup?.();
    }
    onProgress?.(n, doc.numPages);
  }
  return { pages, imagePages };
}

/**
 * スキャンした紙に、柱やページ番号だけを文字で重ねたページか。
 * 文字が上下の余白にしかなく、ページに画像が貼ってあるとき、そうみなす（本文は、画像の中にある）。
 */
async function isScanWithHeader(
  page: PdfPageLike,
  runs: Run[],
  height: number,
  imageOps: ReadonlySet<number>,
): Promise<boolean> {
  if (!runs.every((r) => r.y < height * HEADER_ZONE || r.y > height * (1 - HEADER_ZONE))) return false;
  if (!page.getOperatorList) return false;
  const { fnArray } = await page.getOperatorList();
  return Array.from(fnArray).some((fn) => imageOps.has(fn));
}
