/** ヘッダー・フッター・ページ番号の行を見つけて取り除く。 */
import type { Line } from './types';

const PAGE_NUMBER = new RegExp(
  '^(?:' +
    '[-–—‐−\\s]*(?:p\\.?\\s*|page\\s*)?[0-9０-９]{1,4}(?:\\s*(?:/|of|／)\\s*[0-9０-９]{1,4})?(?:\\s*ページ|\\s*頁)?[-–—‐−\\s]*' +
    // ローマ数字（i, ii, iv, xii …）。ふつうの単語を巻き込まないよう、正しい並びだけを認める
    '|[-–—‐−\\s]*(?=[ivxl])(?:xl|l?x{0,3})(?:ix|iv|v?i{0,3})[-–—‐−\\s]*' +
    ')$',
  'i',
);

export function isPageNumber(text: string): boolean {
  const t = text.trim();
  return t !== '' && PAGE_NUMBER.test(t);
}

/** 紙面の上下の端から、この割合までを余白とみなす。ヘッダー・フッター・ページ番号は、ここにある行から探す。 */
export const HEADER_ZONE = 0.12;
/** 本文の字より、これ以上大きい字の行は、ページ番号とみなさない（章や節の番号） */
const HEADING_SCALE = 1.2;

export interface PageLines {
  height: number;
  lines: Line[];
}

/** 数字を # に置き換えて、ページごとに変わる番号の違いを無視する。 */
const signature = (text: string) => text.trim().replace(/[0-9０-９]+/g, '#').replace(/\s+/g, ' ');

export function stripHeaderFooter(pages: PageLines[]): { pages: PageLines[]; removed: number } {
  const marks = pages.map(() => new Set<Line>());

  // 1. 複数のページの同じ位置にくり返し現れる行
  if (pages.length >= 2) {
    const seen = new Map<string, { page: number; line: Line }[]>();
    pages.forEach((p, pi) => {
      const sorted = [...p.lines].sort((a, b) => a.y - b.y);
      const edge = new Set([...sorted.slice(0, 2), ...sorted.slice(-2)]);
      for (const l of edge) {
        // 表の行は、どのページでも同じ見出しで始まり、数字だけが違う行が並ぶ。くり返しの行とは見分けられないので、対象にしない
        if (l.pre) continue;
        const zone = l.y < p.height * HEADER_ZONE ? 'top' : l.y > p.height * (1 - HEADER_ZONE) ? 'bottom' : null;
        if (!zone) continue;
        const key = `${zone}|${signature(l.text)}`;
        const list = seen.get(key) ?? [];
        list.push({ page: pi, line: l });
        seen.set(key, list);
      }
    });
    const need = Math.max(2, Math.ceil(pages.length * 0.4));
    for (const list of seen.values()) {
      if (new Set(list.map((e) => e.page)).size < need) continue;
      for (const e of list) marks[e.page].add(e.line);
    }
  }

  // 2. 上下の余白に単独で置かれたページ番号
  // 本文の字の大きさ（文書全体の行の中央値）。ページ番号は、本文と同じか、それより小さい字で組まれる
  const sizes = pages.flatMap((p) => p.lines.map((l) => l.size)).sort((a, b) => a - b);
  const body = sizes.length ? sizes[sizes.length >> 1] : 0;
  pages.forEach((p, pi) => {
    const sorted = [...p.lines].filter((l) => !marks[pi].has(l)).sort((a, b) => a.y - b.y);
    if (sorted.length < 2) return;
    const check = (l: Line, neighbor: Line, zone: 'top' | 'bottom') => {
      const inZone = zone === 'top' ? l.y < p.height * HEADER_ZONE : l.y > p.height * (1 - HEADER_ZONE);
      if (!inZone || l.pre || !isPageNumber(l.text)) return;
      // 大きな字で組まれた「1」「II」は、章や節の番号
      if (l.size > HEADING_SCALE * body) return;
      if (Math.abs(l.y - neighbor.y) < 1.5 * Math.max(l.size, neighbor.size)) return;
      marks[pi].add(l);
    };
    check(sorted[0], sorted[1], 'top');
    check(sorted[sorted.length - 1], sorted[sorted.length - 2], 'bottom');
  });

  let removed = 0;
  const out = pages.map((p, pi) => {
    removed += marks[pi].size;
    return { height: p.height, lines: p.lines.filter((l) => !marks[pi].has(l)) };
  });
  return { pages: out, removed };
}
