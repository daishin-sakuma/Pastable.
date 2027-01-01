/**
 * 端末（等幅の画面）からコピーした文章を見分ける。
 *
 * 端末で動く道具（AI の CLI など）は、文章を画面の幅で折り返して描く。そこからコピーすると、
 * 折り返しがそのまま改行になり、行頭には字下げの空白が付く。紙面の文章と違うのは、次の点。
 * - 字の幅が決まっている（全角は 2 桁、ほかは 1 桁）ので、行の長さを桁数で正確に測れる
 * - 折り返しは、空白で区切った語の単位で起きる。次の語が残りの桁に入らなければ、行は右端の手前で終わる
 * - 箇条書きの続きの行は、印の幅だけ字下げされる
 */

/** 全角（2 桁）で描かれる文字か。 */
function isWide(c: number): boolean {
  return (
    (c >= 0x1100 && c <= 0x115f) || // ハングル字母
    (c >= 0x2e80 && c <= 0x303e) || // 部首、CJK の約物
    (c >= 0x3041 && c <= 0x33ff) || // かな、囲み文字、組み文字
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x4e00 && c <= 0x9fff) ||
    (c >= 0xa000 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) || // ハングル
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) ||
    (c >= 0xff00 && c <= 0xff60) || // 全角英数
    (c >= 0xffe0 && c <= 0xffe6) ||
    (c >= 0x1f300 && c <= 0x1f64f) || // 絵文字
    (c >= 0x1f680 && c <= 0x1f6ff) ||
    (c >= 0x1f900 && c <= 0x1f9ff) ||
    (c >= 0x20000 && c <= 0x3fffd) ||
    // 絵文字として描かれる記号（✅ ❌ ⭐ など）
    c === 0x2705 ||
    c === 0x274c ||
    c === 0x274e ||
    c === 0x2728 ||
    c === 0x2b50 ||
    c === 0x2b55 ||
    (c >= 0x2753 && c <= 0x2755) ||
    c === 0x2757 ||
    (c >= 0x2795 && c <= 0x2797) ||
    (c >= 0x23e9 && c <= 0x23ec) ||
    c === 0x26a1 ||
    c === 0x26d4
  );
}

/** 端末での 1 文字の桁数。 */
export function charColumns(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c < 0x20 || (c >= 0x7f && c < 0xa0)) return 0;
  // 結合文字、幅のない文字、字形の選択
  if ((c >= 0x300 && c <= 0x36f) || (c >= 0x200b && c <= 0x200f) || c === 0x2060 || c === 0xfeff) return 0;
  if (c >= 0xfe00 && c <= 0xfe0f) return 0;
  return isWide(c) ? 2 : 1;
}

/** 端末での文字列の桁数。 */
export function columns(s: string): number {
  let n = 0;
  for (const ch of s) n += charColumns(ch);
  return n;
}

const leading = (row: string) => /^ */.exec(row)![0].length;

/** 発言の頭に付く印のうち、文書には使われないもの（どこにあっても取り除く） */
const SPEAKER = /^⏺(?= |$)/u;
/** 発言の頭に付く印のうち、箇条書きの印でもあるもの（発言の頭だと分かるときだけ取り除く） */
const SPEAKER_OR_BULLET = /^[●•](?= )/u;
/** 発言の頭に付く印のうち、文書では飾りや箇条書きの印にも使うもの（続きの行が字下げされているときだけ取り除く） */
const SPEAKER_OR_ORNAMENT = /^✦(?= |$)/u;

/**
 * ``` で囲んだコードの行の位置（囲みの行も含む）。
 * 閉じていない囲みがあるときは、どこからどこまでがコードか分からないので、囲みとして扱わない。
 */
export function fencedRows(rows: string[]): Set<number> {
  const fenced = new Set<number>();
  const fences = rows.map((row, i) => (/^\s*```/.test(row) ? i : -1)).filter((i) => i >= 0);
  if (fences.length % 2 !== 0) return fenced;
  for (let k = 0; k < fences.length; k += 2) {
    for (let i = fences[k]; i <= fences[k + 1]; i++) fenced.add(i);
  }
  return fenced;
}

/** 行頭の空白の幅（タブは 4 桁に数える）。 */
const depth = (row: string) => columns(/^[ \t]*/.exec(row)![0].replace(/\t/g, '    '));
/** 箇条書きの項目（コロンで終わる行のあとに続いていても、コードではない） */
const LIST_ITEM = /^\s*(?:[-*+・•●]|\d+[.)])\s/u;
/** かっこを開いたまま終わる行。文章の行が、折り返しの位置でこれらの字で終わることは、ほとんどない */
const OPENS_BRACKET = /[{[(]$/;
/** コロンで終わる、ブロックの始まりの行（def f(): / for x in xs: / else: など）。文章の行とは、まず重ならない */
const OPENS_BLOCK =
  /^\s*(?:(?:async\s+)?def\s+\w+\s*\(.*|class\s+\w+.*|(?:async\s+)?for\s.+\sin\s.+|elif\s.+|except\b.*|else|try|finally):$/;
/**
 * コロンで終わる、ブロックの始まりかもしれない行（if x: / while x: など）。
 * 「if so:」のように、文章にもある形なので、次の行が 4 桁以上深く字下げされているときだけ、ブロックの始まりとみなす
 */
const MAY_OPEN_BLOCK = /^\s*(?:if|while|with|match|case)\s.+:$/;

/** 次の行から、字下げされたブロックが始まる行（コードの行）かどうか。 */
function opensBlock(row: string, next: string | undefined): boolean {
  if (next === undefined || next.trim() === '') return false;
  const deeper = depth(next) - depth(row);
  if (deeper <= 0) return false;
  const text = row.trimEnd();
  if (OPENS_BRACKET.test(text)) return true;
  if (LIST_ITEM.test(next)) return false;
  return OPENS_BLOCK.test(text) || (deeper >= 4 && MAY_OPEN_BLOCK.test(text));
}

/**
 * 囲まれていないコードの行の位置。
 * 空行で区切られたまとまりのうち、次のどちらかに当てはまるものを、コードとみなす。
 * - 字下げされたブロックを始める行がある（かっこを開いたまま終わる行、def や if で始まりコロンで終わる行）
 * - どの行も ; { } で終わっている
 * コードとみなしたまとまりは、行をつながず、字下げもそのまま残す。
 */
export function codeRows(rows: string[]): Set<number> {
  const code = new Set<number>();
  let start = 0;
  for (let i = 0; i <= rows.length; i++) {
    if (i < rows.length && rows[i].trim() !== '') continue;
    const block = rows.slice(start, i);
    const structured = block.some((row, k) => opensBlock(row, block[k + 1]));
    const terminated = block.length >= 2 && block.every((row) => /[;{}]$/.test(row.trimEnd()));
    if (structured || terminated) for (let k = start; k < i; k++) code.add(k);
    start = i + 1;
  }
  return code;
}

/**
 * 発言の頭の印を、同じ桁数の空白に置き換える。
 * AI の CLI は、発言の 1 行目の頭に印（⏺ など）を描き、2 行目からを印の幅だけ字下げする。
 */
function blankSpeakerMarks(rows: string[]): string[] {
  // ``` で囲んだコードの中の字は、印と同じ字でも、コードの一部
  const fenced = fencedRows(rows);
  const blank = (row: string, mark: RegExp) => row.replace(mark, (found) => ' '.repeat(columns(found)));
  let out = rows.map((row, i) => (fenced.has(i) ? row : blank(row, SPEAKER)));
  // ✦ は、文書の飾りや箇条書きにも使う。印のない行がどれも 2 桁以上字下げされていて、そういう行が 1 つでもあれば、発言の頭
  // （発言の 2 行目からは、印の幅だけ字下げされる）
  const plain = out.filter((row, i) => !fenced.has(i) && row.trim() !== '' && !SPEAKER_OR_ORNAMENT.test(row));
  if (plain.length > 0 && plain.every((row) => leading(row) >= 2)) {
    out = out.map((row, i) => (fenced.has(i) ? row : blank(row, SPEAKER_OR_ORNAMENT)));
  }
  // ● や • は、ふつうの箇条書きにも使う。先頭の行にだけあって、ほかの行がどれも字下げされているなら、発言の頭
  const filled = out.map((row, i) => (row.trim() === '' ? -1 : i)).filter((i) => i >= 0);
  const [first, ...rest] = filled;
  if (
    first !== undefined &&
    rest.length > 0 &&
    SPEAKER_OR_BULLET.test(out[first]) &&
    rest.every((i) => leading(out[i]) >= 2)
  ) {
    out[first] = out[first].replace(SPEAKER_OR_BULLET, (mark) => ' '.repeat(columns(mark)));
  }
  return out;
}

export interface TerminalText {
  /** 発言の頭の印と、全体に共通する字下げを取り除いた行 */
  rows: string[];
  /** 端末からコピーした文章（桁数で行の長さを測れる） */
  mono: boolean;
}

/**
 * 端末からコピーした文章かどうかを見分け、発言の頭の印と共通の字下げを取り除く。
 * 2 行目からのすべての行が 2 桁以上字下げされていれば、端末からのコピーとみなす
 * （紙面からコピーした文章には、行頭の空白が付かない）。
 */
export function readTerminal(input: string[]): TerminalText {
  const rows = blankSpeakerMarks(input);
  const filled = rows.map((row, i) => (row.trim() === '' ? -1 : i)).filter((i) => i >= 0);
  if (filled.length < 2) return { rows, mono: false };
  const [first, ...rest] = filled;
  if (rest.some((i) => leading(rows[i]) < 2)) return { rows, mono: false };
  // 1 行目だけが字下げされていないとき、その行がブロックを始める行（def f(): など）なら、2 行目からの字下げは、
  // 画面の余白ではなく、コードの字下げ。取り除かない
  if (leading(rows[first]) < 2 && opensBlock(rows[first], rows[rest[0]])) return { rows, mono: false };
  // 1 行目は、字下げを含めずに選んでコピーされることがある。そのときは、ほかの行のうち、
  // いちばん浅い字下げと同じ位置から始まっていたとみなす。1 行目も字下げされていれば、1 行目も含めて共通の字下げを求める
  // （コードでは、1 行目がいちばん浅いことが多い）
  const lead = leading(rows[first]);
  const indent = (lead >= 2 ? filled : rest).reduce((least, i) => Math.min(least, leading(rows[i])), Infinity);
  return {
    rows: rows.map((row, i) => {
      if (row.trim() === '') return '';
      if (i === first && lead < indent) return row.slice(lead);
      return row.slice(indent);
    }),
    mono: true,
  };
}

/**
 * そのまま残す行（つながず、空白も詰めない）の位置。
 * - ``` で囲んだコード
 * - 罫線で描いた表、| で区切った表
 * - タブで区切った表（タブの数が同じ行が、2 行以上続くところ）
 */
export function preformattedRows(rows: string[]): Set<number> {
  const pre = new Set<number>();
  for (const i of fencedRows(rows)) if (rows[i].trim() !== '') pre.add(i);
  // 行頭のタブは、段落の字下げかもしれないので、数えない
  const tabs = rows.map((row) => (row.trim() === '' ? 0 : row.trimStart().split('\t').length - 1));
  rows.forEach((row, i) => {
    const text = row.trim();
    if (/^[\u2500-\u257f]/.test(text) || /^\|.+\|$/.test(text)) pre.add(i);
    if (tabs[i] > 0 && (tabs[i - 1] === tabs[i] || tabs[i + 1] === tabs[i])) pre.add(i);
  });
  return pre;
}
