/** 文字種の判定と、文字幅の見積もり。 */

/**
 * 単語間にスペースを置かない文字（かな・漢字・全角約物・全角英数）。
 * 全角スペース (U+3000) とハングルは含めない。
 */
export function isCJK(ch: string | undefined): boolean {
  if (!ch) return false;
  const c = ch.codePointAt(0)!;
  return (
    (c >= 0x2e80 && c <= 0x2fdf) || // 部首（PDF には、漢字の代わりに部首の符号で入っていることがある）
    (c >= 0x3001 && c <= 0x303f) || // CJK の約物
    (c >= 0x3040 && c <= 0x30ff) || // ひらがな・カタカナ
    (c >= 0x31f0 && c <= 0x31ff) || // カタカナ拡張
    (c >= 0x3200 && c <= 0x33ff) || // 囲み文字・組み文字（㈱ ㎡ など）
    (c >= 0x3400 && c <= 0x4dbf) || // 漢字拡張 A
    (c >= 0x4e00 && c <= 0x9fff) || // 漢字
    (c >= 0xf900 && c <= 0xfaff) || // 互換漢字
    (c >= 0xff01 && c <= 0xff9f) || // 全角英数・半角カナ
    (c >= 0xffe0 && c <= 0xffe6) || // 全角記号
    (c >= 0x20000 && c <= 0x3ffff) // 漢字拡張 B 以降（第 2 面・第 3 面）
  );
}

export function firstChar(s: string): string | undefined {
  const cp = s.codePointAt(0);
  return cp === undefined ? undefined : String.fromCodePoint(cp);
}

export function lastChar(s: string): string | undefined {
  if (!s) return undefined;
  const last = s.charCodeAt(s.length - 1);
  if (last >= 0xdc00 && last <= 0xdfff && s.length >= 2) return s.slice(-2);
  return s.slice(-1);
}

// ASCII 0x20–0x7e の文字幅（Helvetica の字幅、1/1000 em）。
// 座標のないテキストでも、行の長さを書体に近い精度で見積もるために使う。
const ASCII_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
  278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260,
  334, 584,
];

/** 1 文字の幅を em 単位で見積もる（座標のないテキストから行の長さを測るため）。 */
export function charWidthEm(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c === 0x3000) return 1;
  if (c === 0x09) return 2;
  if (c === 0xa0) return 0.278;
  if (c >= 0xff61 && c <= 0xff9f) return 0.5; // 半角カナ
  if (isCJK(ch)) return 1;
  if (c >= 0x20 && c < 0x7f) return ASCII_WIDTHS[c - 0x20] / 1000;
  // 和文フォントで全角になる記号（丸数字・矢印・罫線・図形・※ など）
  if (
    (c >= 0x2460 && c <= 0x24ff) ||
    (c >= 0x2190 && c <= 0x21ff) ||
    (c >= 0x2500 && c <= 0x27bf) ||
    c === 0x203b ||
    c === 0x2026 ||
    c === 0x2015
  ) {
    return 1;
  }
  return 0.55;
}

export function textWidthEm(s: string): number {
  let w = 0;
  for (const ch of s) w += charWidthEm(ch);
  return w;
}

/** 文の終わりで終わっているか（閉じ括弧は読み飛ばす）。 */
export function endsSentence(s: string): boolean {
  return /[。．.!?！？][」』）)\]］”"’'】〕》〉]*$/.test(s);
}

/** 文の終わり、またはコロンで終わっているか。 */
export function endsClause(s: string): boolean {
  return endsSentence(s) || /[:：;；]$/.test(s);
}

/**
 * 行頭に来られない約物（句読点と閉じ括弧）だけの行。
 * 幅の狭い画面では、行の終わりに入らなかった句点が、それだけで次の行へ送られる（句点だけの行を書く人はいない）。
 */
export const LONE_CLOSING = /^[、。，．！？）」』】〕》〉]+$/;

const SYMBOL_BULLET = /^[•◦▪▫●○◎■□◆◇▶▷►‣⁃∙·・※＊✓✔➢➤✦]/;
const DASH_BULLET = /^[-–—−*+]\s/;
const NUMBER_MARKER = new RegExp(
  '^(?:' +
    // (1) （ア） (a) など
    '[(（]\\s?(?:\\d{1,3}|[0-9０-９]{1,3}|[a-zA-Z]|[ivxIVX]{1,4}|[ぁ-ん]|[ァ-ヶ]|[一二三四五六七八九十]{1,3})\\s?[)）]' +
    // 1. 1) a. iv) など（直後が空白か和文）
    '|(?:\\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)](?=\\s|[^\\x00-\\x7f]|$)' +
    // １． 1． 1、
    '|[0-9０-９]{1,3}[．、）]' +
    // 丸数字など
    '|[①-⑳⑴-⒇⒈-⒛㈠-㈩]' +
    // 第3章 第二条 など
    '|第[0-9０-９一二三四五六七八九十百]+[章節条項部編款]' +
    ')',
);

export type MarkerKind = 'bullet' | 'number' | null;

/** 行頭が箇条書きの記号・番号かどうか。 */
export function markerKind(s: string): MarkerKind {
  if (SYMBOL_BULLET.test(s) || DASH_BULLET.test(s)) return 'bullet';
  if (NUMBER_MARKER.test(s)) return 'number';
  return null;
}

/** Markdown の箇条書きの印（- や 1. と、それを描き直した •）。端末では、続きの行がこの幅だけ字下げされる */
const HANGING_MARKER = /^(?:[-*+•◦▪‣⁃]|\d{1,3}[.)])\s+/;

/**
 * 行頭の箇条書きの印と、そのあとの空白を合わせた長さ（文字数）。
 * 続きの行が印の幅だけ字下げされる種類の印（Markdown の箇条書き）でなければ 0。
 */
export function hangingMarkerLength(s: string): number {
  return HANGING_MARKER.exec(s)?.[0].length ?? 0;
}

/**
 * 行頭の「分割できないひとかたまり」の幅 (em)。
 * 前の行の余白にこれが収まるなら、前の行は紙面の都合ではなく意図して改行されている。
 */
export function firstTokenWidthEm(s: string): number {
  const chars = Array.from(s);
  if (chars.length === 0) return 0;
  if (isCJK(chars[0])) {
    // 1 文字 ＋ 行頭に来られない約物
    let w = charWidthEm(chars[0]);
    for (let i = 1; i < chars.length && /[、。，．）」』】〕》〉！？ー々ゃゅょっャュョッ]/.test(chars[i]); i++) {
      w += charWidthEm(chars[i]);
    }
    return w;
  }
  let w = 0;
  for (const ch of chars) {
    if (/\s/.test(ch) || isCJK(ch)) break;
    w += charWidthEm(ch);
  }
  return w;
}

/** いちばん小さい値（引数に展開しないので、要素がいくら多くてもよい）。空なら Infinity */
export const minOf = (values: number[]) => values.reduce((least, v) => (v < least ? v : least), Infinity);
/** いちばん大きい値。空なら -Infinity */
export const maxOf = (values: number[]) => values.reduce((most, v) => (v > most ? v : most), -Infinity);

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** かな・漢字（約物と中黒は除く）。正規表現の、文字の集まりとして使う */
export const KANA_KANJI = '[\\u3040-\\u309f\\u30a1-\\u30fa\\u30fc-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff]';

/** 半角の句読点（正規表現の、文字の集まりとして使う） */
export const ASCII_PUNCT = '[,:;!?]';

/** 和文と英字・数字・半角の句読点のあいだに、空白を入れて書いているか */
export interface SpacingHabit {
  alpha: boolean;
  digit: boolean;
  punct: boolean;
}

/**
 * その文章が、和文と英字・数字のあいだに空白を入れて書かれているかを数える。
 * @param lenient 空白を入れているところのほうが多ければ、数が少なくても、入れて書いているとみなす
 */
export function spacingHabit(rows: string[], lenient = false): SpacingHabit {
  const count = (pattern: RegExp) => rows.reduce((n, row) => n + (row.match(pattern)?.length ?? 0), 0);
  const around = (ascii: string, gap: string) =>
    count(new RegExp(`(?<=${KANA_KANJI})${gap}(?=${ascii})|(?<=${ascii})${gap}(?=${KANA_KANJI})`, 'g'));
  const habit = (ascii: string) => {
    const spaced = around(ascii, ' ');
    if (lenient) return spaced > around(ascii, '');
    return spaced >= 2 && spaced >= 3 * around(ascii, '');
  };
  // 半角の句読点（: , など）のあとは、ふつう空白を置く。詰めて書いているところのほうが多いときだけ、詰める
  const after = (gap: string) => count(new RegExp(`(?<=${ASCII_PUNCT})${gap}(?=${KANA_KANJI})`, 'g'));
  return { alpha: habit('[A-Za-z]'), digit: habit('[0-9]'), punct: after(' ') >= after('') };
}
