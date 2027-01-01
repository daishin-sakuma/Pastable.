/** PDF のページのうち、画像にして文字認識で読むものの見分けと、ページの後始末。 */
import { describe, expect, it } from 'vitest';
import { extractPdf } from '../src/adapters/pdf';

const PAINT_IMAGE = 85;
const IMAGE_OPS = new Set([PAINT_IMAGE]);
/** 上から y の位置に置いた、横書きの文字列 */
const item = (str: string, y: number) => ({ str, transform: [10, 0, 0, 10, 60, y], width: str.length * 6, height: 10 });

function documentOf(pages: { items: object[]; ops?: number[]; fail?: boolean }[]) {
  const cleaned: number[] = [];
  const asked: number[] = [];
  const doc = {
    numPages: pages.length,
    getPage: async (n: number) => ({
      getViewport: () => ({ width: 600, height: 800, transform: [1, 0, 0, 1, 0, 0] }),
      getTextContent: async () => {
        if (pages[n - 1].fail) throw new Error('broken page');
        return { items: pages[n - 1].items };
      },
      getOperatorList: async () => {
        asked.push(n);
        return { fnArray: pages[n - 1].ops ?? [] };
      },
      cleanup: () => void cleaned.push(n),
    }),
  };
  return { doc, cleaned, asked };
}

const header = item('Annual Report 2026 — Confidential', 30);
const footer = item('Page 12 of 40', 780);
const body = item('The body of the page is real text, not a picture.', 400);

describe('文字認識で読むページ', () => {
  it('上下の余白にしか文字がなく、画像が貼ってあるページは、文字認識で読む（スキャンに柱だけを重ねたもの）', async () => {
    const { doc } = documentOf([
      { items: [header, footer], ops: [1, PAINT_IMAGE, 2] },
      { items: [header, body, footer], ops: [PAINT_IMAGE] },
      { items: [header, footer], ops: [1, 2] },
      { items: [], ops: [] },
    ]);
    const { pages, imagePages } = await extractPdf(doc, undefined, undefined, IMAGE_OPS);
    // 1：柱だけ＋画像。4：文字がない。本文のあるページ（2）と、画像のないページ（3）は、文字情報から読む
    expect(imagePages).toEqual([1, 4]);
    // 取り出せた文字は、文字認識で何も読めなかったときのために残しておく
    expect(pages[0].runs.map((run) => run.str)).toEqual([header.str, footer.str]);
  });

  it('本文のあるページでは、描く命令を調べない（調べるのは、余白にしか文字のないページだけ）', async () => {
    const { doc, asked } = documentOf([
      { items: [header, body], ops: [PAINT_IMAGE] },
      { items: [header], ops: [PAINT_IMAGE] },
    ]);
    await extractPdf(doc, undefined, undefined, IMAGE_OPS);
    expect(asked).toEqual([2]);
  });

  it('画像を描く命令の番号を渡さなければ、これまでどおり、文字の数と向きだけで決める', async () => {
    const { doc, asked } = documentOf([{ items: [header, footer], ops: [PAINT_IMAGE] }]);
    expect((await extractPdf(doc)).imagePages).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe('ページの後始末', () => {
  it('ページを読めなかったときも、そのページのために確保したものを返す', async () => {
    const { doc, cleaned } = documentOf([{ items: [body] }, { items: [], fail: true }, { items: [body] }]);
    await expect(extractPdf(doc)).rejects.toThrow('broken page');
    expect(cleaned).toEqual([1, 2]);
  });
});
