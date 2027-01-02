/**
 * 行の並びから段落を復元する。
 *
 * 紙面の都合の改行（行が右端まで届いて折り返したもの、ページや段の切り替わり）はつなぎ、
 * 意図した改行（行が途中で終わる、行間が空く、字下げで始まる、箇条書きが始まる）は残す。
 */
import {
  charWidthEm,
  endsClause,
  endsSentence,
  firstChar,
  firstTokenWidthEm,
  hangingMarkerLength,
  ASCII_PUNCT,
  isCJK,
  KANA_KANJI,
  lastChar,
  LONE_CLOSING,
  markerKind,
  maxOf,
  median,
  minOf,
  spacingHabit,
  textWidthEm,
} from './chars';
import { markdownRow, markdownRule } from './table';
import { charColumns, columns } from './terminal';
import type { Line, Options, ReflowResult, SourceKind } from './types';

interface WorkLine extends Line {
  /** その行が属する版面の右端 */
  right: number;
  /** その行が属する版面の左端（字下げの基準） */
  left: number;
  /** その行のまわりの行送り ÷ 文字サイズ。前後に同じ大きさの行がなければ NaN。 */
  pitch: number;
  /** 中央揃えで組まれている行 */
  centered: boolean;
  group: Group;
  /**
   * 端末からコピーした行で、行頭の「空白で区切られたひとかたまり」の桁数。
   * かたまりが行の終わりまで続き、次の行へ折り返しているときは、その先も合わせた桁数。
   */
  lead: number;
  /** 端末からコピーした行で、前の行とのあいだ（折り返しの位置）に空白があったと分かっている */
  spaceBefore?: boolean;
  /** 端末からコピーした行で、この行だけが、ほかのどの行よりも長い（画面の右端を、この行の長さから決めている） */
  sole?: boolean;
  /** sole のうち、次の行へ文が続いていないもの（その行で段落が終わっている） */
  longest?: boolean;
  /** 端末からコピーした行で、コードのまとまりの中にある（行をつながない） */
  code?: boolean;
}

interface Group {
  key: string;
  lines: WorkLine[];
  right: number;
  left: number;
  minX0: number;
  maxX1: number;
  /** 標準の行送り ÷ 文字サイズ */
  pitch: number;
  page: number;
  col: number;
  /** 中央揃えの行が大半を占める（案内状やチラシのように、全体が中央揃えで組まれている） */
  centered: boolean;
  /**
   * 行ごとに改行して組まれている（挨拶状や案内状のように、句読点を使わず、行の終わりで文を区切る書き方）。
   * 行が端まで届いていても、折り返しではない。
   */
  unwrapped: boolean;
  /** 和文と英字・数字のあいだに、空白を入れる書き方をしているか（端末からコピーした文章で、折り返しをつなぐときに使う） */
  spaced: { alpha: boolean; digit: boolean; punct: boolean };
}

type Break = 'line' | 'blank' | 'auto';

interface Paragraph {
  lines: WorkLine[];
  before: Break | null;
}

const sameSize = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b) <= 0.12;

/**
 * 行間の広さ。標準の行送りで組んだ場合のベースライン間隔に対する比で表す。
 * 文字サイズの違う行（見出しと本文）のあいだでは、上の行の下半分と下の行の上半分から標準の間隔を見積もる。
 */
function gapRatio(a: WorkLine, b: WorkLine): number {
  const pitch = pairPitch(a, b);
  const natural = a.size * (pitch / 2 - 0.38) + b.size * (pitch / 2 + 0.38);
  return (b.y - a.y) / Math.max(natural, 0.01);
}

/**
 * 2 行のあいだの標準の行送り。同じ文書でも、引用や欧文の段落は本文と行送りが違うことがあるので、
 * その 2 行のまわりの行送りを優先し、分からなければ段全体の標準を使う。
 */
function pairPitch(a: WorkLine, b: WorkLine): number {
  const overall = b.group.pitch;
  if (!sameSize(a.size, b.size)) return overall;
  const local = Math.min(Number.isNaN(a.pitch) ? Infinity : a.pitch, Number.isNaN(b.pitch) ? Infinity : b.pitch);
  // まわりの行送り自体が段落間の空きである場合（1 行の段落が続くとき）は、段全体の標準を使う
  if (!Number.isFinite(local) || local > 1.3 * overall) return overall;
  return local;
}

/**
 * 2 行が中央揃えで並んでいるか。中心がそろっていて、幅が違う（左右の端がどちらもずれている）。
 * 中央揃えの文章では、行の長さに関係なく、改行はすべて書き手が入れたもの。
 */
function centeredPair(a: Line, b: Line): boolean {
  return sameCenter(a, b) && Math.abs(a.x1 - a.x0 - (b.x1 - b.x0)) > 1.5 * Math.max(a.size, b.size);
}

/** 2 行の中心がそろっているか。 */
function sameCenter(a: Line, b: Line): boolean {
  const tolerance = (a.ocr || b.ocr ? 0.75 : 0.4) * Math.max(a.size, b.size);
  return Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) <= tolerance;
}

/**
 * 中央揃えだと言い切れる並び。字下げで始まり右端の少し手前で終わる行の次に、幅いっぱいの行が来る場合
 * （ふつうの段落の書き出し）も中心がそろって見えるので、それとは区別できるものに限る。
 */
function strongCenteredPair(a: Line, b: Line): boolean {
  if (!centeredPair(a, b)) return false;
  const em = Math.max(a.size, b.size);
  const narrowerIsSecond = b.x1 - b.x0 < a.x1 - a.x0;
  return narrowerIsSecond || Math.abs(a.x0 - b.x0) > 3 * em;
}

/** 外れ値に引きずられない右端。少なくとも 2 行（全体の 8%）がそこまで届いている位置。 */
function robustRight(lines: Line[]): number {
  const xs = lines.map((l) => l.x1).sort((a, b) => b - a);
  if (xs.length < 4) return xs[0];
  const need = Math.max(2, Math.ceil(xs.length * 0.08));
  const em = median(lines.map((l) => l.size));
  for (let i = 0; i < xs.length; i++) {
    let support = 0;
    for (let k = i; k < xs.length && xs[k] >= xs[i] - 0.75 * em; k++) support++;
    if (support >= need) return xs[i];
  }
  return xs[0];
}

/**
 * 本文の左端。全体の 15% 以上の行が始まっている位置のうち、いちばん左のもの。
 * 短い段落ばかりの文書では字下げした行のほうが多くなるので、最頻値ではなく左側を採る。
 * 一方、少数の行だけが左へはみ出している場合（突き出した見出しなど）には引きずられない。
 */
function modeLeft(lines: Line[]): number {
  const em = median(lines.map((l) => l.size));
  const xs = lines.map((l) => l.x0).sort((a, b) => a - b);
  const need = Math.max(1, Math.ceil(xs.length * 0.15));
  for (let i = 0; i < xs.length; i++) {
    let count = 0;
    for (let k = i; k < xs.length && xs[k] <= xs[i] + 0.25 * em; k++) count++;
    if (count >= need) return xs[i];
  }
  return xs[0];
}

/** 部首として符号化された字（康熙部首と、部首補助のうち漢字に対応づけられているもの） */
const RADICALS = /[\u2e9f\u2ef3\u2f00-\u2fd5]/g;

function tidy(text: string, keepSpaces = false): string {
  return (
    text
      .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
      // PDF には、「一」「人」「日」などが部首の符号で入っていることがある。見た目は同じでも、
      // 貼り付けた先で検索にかからないので、ふつうの漢字に直す
      .replace(RADICALS, (ch) => ch.normalize('NFKC'))
      .replace(/\u00a0/g, ' ')
      .replace(/\ufb00/g, 'ff')
      .replace(/\ufb01/g, 'fi')
      .replace(/\ufb02/g, 'fl')
      .replace(/\ufb03/g, 'ffi')
      .replace(/\ufb04/g, 'ffl')
      // 端末からコピーした行では、続けて並ぶ空白を詰めない（コードの位置合わせに使われる）
      .replace(/ {2,}/g, keepSpaces ? '$&' : ' ')
  );
}

/** 和文の文字間にある半角スペースを数える・取り除く。 */
function cjkSpaceInfo(text: string): { spaced: number; adjacent: number } {
  const chars = Array.from(text);
  let spaced = 0;
  let adjacent = 0;
  for (let i = 0; i + 1 < chars.length; i++) {
    if (!isCJK(chars[i])) continue;
    if (isCJK(chars[i + 1])) adjacent++;
    else if (chars[i + 1] === ' ') {
      let k = i + 1;
      while (chars[k] === ' ') k++;
      if (isCJK(chars[k])) spaced++;
    }
  }
  return { spaced, adjacent };
}

function removeCjkSpaces(text: string): string {
  const chars = Array.from(text);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === ' ' && isCJK(lastChar(out))) {
      let k = i;
      while (chars[k] === ' ') k++;
      if (isCJK(chars[k])) {
        i = k - 1;
        continue;
      }
    }
    out += chars[i];
  }
  return out;
}

/**
 * 和文の文字間スペースを整理する。
 * smart では、両端揃えで文字間が広がったために入ったスペース（1 行に多数あり、1 つずつは狭い）だけを取り除く。
 */
function fixCjkSpaces(line: Line, options: Options, source: SourceKind): string {
  const text = line.text;
  if (options.cjkSpaces === 'keep' || !text.includes(' ')) return text;
  if (options.cjkSpaces === 'remove' || source === 'ocr') return removeCjkSpaces(text);
  const { spaced, adjacent } = cjkSpaceInfo(text);
  if (spaced < 3 || spaced / (spaced + adjacent) < 0.3) return text;
  // スペースを除いた文字の幅から、スペース 1 つあたりの幅を見積もる
  let natural = 0;
  let spaces = 0;
  for (const ch of text) {
    if (ch === ' ') spaces++;
    else natural += charWidthEm(ch);
  }
  const perSpace = ((line.x1 - line.x0) / line.size - natural) / Math.max(1, spaces);
  return source === 'text' || perSpace < 0.3 ? removeCjkSpaces(text) : text;
}

/**
 * 画像から読み取った表の 1 行を書き出す。Markdown の表にしない設定では、セルをタブで区切る。
 */
function tableRow(cells: string[], head: boolean, options: Options, ocr: boolean): string {
  // 文字認識は、括弧や句読点の隣（字の枠の、形のない側）を空白として読むことがある。本文と同じように、和文のあいだの空白は詰める
  const tight = ocr && options.cjkSpaces !== 'keep' ? cells.map(removeCjkSpaces) : cells;
  const texts = options.wideSymbols && ocr ? tight.map(widenSymbols) : tight;
  if (!options.markdownTables) return texts.join('\t');
  return markdownRow(texts) + (head ? `\n${markdownRule(texts.length)}` : '');
}

/**
 * 文字認識でよく起きる読み違いを直す。
 * 範囲を表す「〜」は、数字のあいだや行頭で「ー」「一」「へ」と読まれやすい（例：11月〜12月 → 11月へ12月）。
 */
export function fixOcrText(text: string): string {
  return text
    .replace(/～/g, '〜')
    .replace(/^[ー一]\s*(?=[0-9０-９])/, '〜')
    .replace(/(?<=[0-9０-９][年月日時分]?)\s*[ー一]\s*(?=[0-9０-９])/g, '〜')
    .replace(/([0-9０-９]+)([年月日時分])へ(?=[0-9０-９]+\2)/g, '$1$2〜');
}

const JA = '\\u3005-\\u3007\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff';
const AFTER_JA = new RegExp(`(?<=[${JA}）」』】〕])([:;]) ?|(?<=[${JA}）」』】〕])([!?])`, 'g');
const PERIOD_AFTER_JA = new RegExp(`(?<=[${JA}）」』】〕])\\.(?=$|[\\s${JA}（「『【〔])`, 'g');
const WIDE: Record<string, string> = { ':': '：', ';': '；', '!': '！', '?': '？' };

/** URL。和文に続けて書かれていることがあるので、ASCII の字だけをたどる */
const URL_LIKE = /https?:\/\/[\x21-\x7e]+/g;
/** ~ で始まるパス（~/.config など） */
const HOME_PATH = /(?<![\x21-\x7e])~\/[\x21-\x7e]*/g;

/** URL として読んだ並びのうち、実際に URL である長さ。文の区切りや、URL を囲んでいた括弧は含めない。 */
function urlLength(text: string): number {
  const count = (s: string, ch: string) => s.split(ch).length - 1;
  let end = text.length;
  for (;;) {
    const ch = text[end - 1];
    const head = text.slice(0, end);
    if (/[.,;:!?'"(]/.test(ch) || (ch === ')' && count(head, ')') > count(head, '('))) end--;
    else return end;
  }
}

/**
 * 和文の中の括弧や記号を、全角にする。
 * 文字認識は全角と半角を見分けられず、( ) : ! ? ~ " を半角で返す。和文ではふつう全角で書くので、全角に直す。
 * 英字に続く括弧で、中身も英数字だけのもの（f(x) や f(x, y) など）は、そのままにする。
 * URL と、~ で始まるパスも、記号を変えると使えなくなるので、そのままにする。
 */
export function widenSymbols(text: string): string {
  if (!isMostlyCJK(text)) return text;
  // そのままにするものは、いったん別の字に置き換えておく
  const kept: string[] = [];
  const keep = (s: string) => `\ue002${kept.push(s) - 1}\ue003`;
  let out = text
    .replace(URL_LIKE, (url) => {
      const end = urlLength(url);
      return keep(url.slice(0, end)) + url.slice(end);
    })
    .replace(HOME_PATH, keep)
    .replace(/([A-Za-z])\(([\x21-\x27\x2a-\x7e]*(?:, [\x21-\x27\x2a-\x7e]+)*)\)/g, '$1\ue000$2\ue001')
    .replace(/ ?\( ?/g, '（')
    .replace(/ ?\) ?/g, '）')
    .replace(/\ue000/g, '(')
    .replace(/\ue001/g, ')')
    .replace(/ ?[~〜] ?/g, '〜')
    .replace(AFTER_JA, (_, colon: string | undefined, mark: string | undefined) => WIDE[colon ?? mark!])
    // 和文の終わりの句点（半角のピリオドとして読まれたもの）。あとに英数字が続くもの（設定.json など）は、そのまま
    .replace(PERIOD_AFTER_JA, '。');
  // 引用符は、開きと閉じが対になっているときだけ直す
  if ((out.match(/"/g) ?? []).length % 2 === 0) {
    let open = false;
    out = out.replace(/"/g, () => ((open = !open) ? '“' : '”'));
  }
  return out.replace(/\ue002(\d+)\ue003/g, (_, index: string) => kept[Number(index)]);
}

/** 行頭・行末の空白を取り、行頭の空白は字下げの量として位置に反映する。 */
function normalize(line: Line, options: Options, source: SourceKind): Line | null {
  if (line.pre) return line.text.trim() === '' ? null : line;
  if (line.mono) {
    // 行頭の空白は、すでに位置に反映してある
    const mono = tidy(line.text, true).replace(/[\s\u3000]+$/, '');
    return mono === '' ? null : { ...line, text: fixCjkSpaces({ ...line, text: mono }, options, source) };
  }
  let text = tidy(line.text);
  let x0 = line.x0;
  const lead = /^[\s\u3000]+/.exec(text);
  if (lead) {
    for (const ch of lead[0]) x0 += charWidthEm(ch) * line.size;
    text = text.slice(lead[0].length);
  }
  text = text.replace(/[\s\u3000]+$/, '');
  if (text === '') return null;
  let fixed = fixCjkSpaces({ ...line, text, x0 }, options, line.ocr ? 'ocr' : source);
  if (line.ocr) fixed = fixOcrText(fixed);
  // 句点は、行をつなぐ前に直しておく（半角のピリオドのままだと、次の行とのあいだに空白が入る）
  if (line.ocr && options.wideSymbols && isMostlyCJK(fixed)) fixed = fixed.replace(PERIOD_AFTER_JA, '。');
  return { ...line, text: fixed, x0: Math.min(x0, line.x1) };
}

function buildGroups(lines: Line[], source: SourceKind): WorkLine[] {
  const groups = new Map<string, Group>();
  const work: WorkLine[] = [];
  for (const l of lines) {
    const key = `${l.page}:${l.col}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        lines: [],
        right: 0,
        left: 0,
        minX0: 0,
        maxX1: 0,
        pitch: NaN,
        page: l.page,
        col: l.col,
        centered: false,
        unwrapped: false,
        spaced: { alpha: false, digit: false, punct: true },
      };
      groups.set(key, g);
    }
    const w: WorkLine = { ...l, right: 0, left: 0, pitch: NaN, centered: false, group: g, lead: 0 };
    g.lines.push(w);
    work.push(w);
  }

  const allPitches: number[] = [];
  for (const g of groups.values()) {
    // 折り返されていない行は、版面の幅を測る材料にしない
    const wrapped = g.lines.filter((l) => !l.solo && !l.pre);
    const basis = wrapped.length ? wrapped : g.lines;
    g.right = robustRight(basis);
    g.left = modeLeft(basis);
    g.minX0 = minOf(basis.map((l) => l.x0));
    g.maxX1 = maxOf(basis.map((l) => l.x1));
    const pitches: number[] = [];
    for (let i = 1; i < g.lines.length; i++) {
      const a = g.lines[i - 1];
      const b = g.lines[i];
      if (!sameSize(a.size, b.size)) continue;
      const p = (b.y - a.y) / Math.max(a.size, b.size);
      if (p > 0.5 && p < 3.2) pitches.push(p);
    }
    if (pitches.length) {
      // 段落間の空きに引きずられないよう、中央値ではなく低い側の値を標準の行送りとする
      const sorted = [...pitches].sort((a, b) => a - b);
      g.pitch = sorted[Math.floor(sorted.length * 0.3)];
      // 貼り付けたテキストでは 1 行送りが標準。全体が 1 行おきになっている場合だけ 2 行送りとみなす
      if (source === 'text' && (pitches.length < 4 || g.pitch < 2)) g.pitch = 1;
      allPitches.push(...pitches);
    }
  }
  const sortedAll = [...allPitches].sort((a, b) => a - b);
  const globalPitch = source === 'text' ? 1 : sortedAll.length ? sortedAll[Math.floor(sortedAll.length * 0.3)] : 1.5;

  // 行数の少ないグループ（最終ページなど）は、同じ版面をもつ別ページのグループから左右の端を借りる
  const rich = [...groups.values()].filter((g) => g.lines.length >= 6);
  for (const g of groups.values()) {
    if (Number.isNaN(g.pitch)) g.pitch = globalPitch;
    if (g.lines.length >= 6) continue;
    const em = median(g.lines.map((l) => l.size));
    const candidates = rich
      .filter((c) => c.left <= g.minX0 + em && c.right >= g.maxX1 - em)
      .sort(
        (a, b) =>
          Math.abs(a.page - g.page) +
          (a.col === g.col ? 0 : 0.5) -
          (Math.abs(b.page - g.page) + (b.col === g.col ? 0 : 0.5)),
      );
    if (candidates.length) {
      g.right = candidates[0].right;
      g.left = candidates[0].left;
      if (!allPitches.length) g.pitch = candidates[0].pitch;
    }
  }

  // 行ごとに、前後の同じ大きさの行との行送りを記録する
  for (const g of groups.values()) {
    const between = (a: WorkLine, b: WorkLine) => {
      if (!sameSize(a.size, b.size)) return Infinity;
      const p = (b.y - a.y) / Math.max(a.size, b.size);
      return p > 0.5 && p < 3.2 ? p : Infinity;
    };
    g.lines.forEach((l, i) => {
      const before = i > 0 ? between(g.lines[i - 1], l) : Infinity;
      const after = i + 1 < g.lines.length ? between(l, g.lines[i + 1]) : Infinity;
      const p = Math.min(before, after);
      l.pitch = Number.isFinite(p) ? p : NaN;
    });
  }

  // 行間の空きと文字サイズの変化で区切ったブロックごとに、版面の端を見直す。
  // 引用のように版面より狭く組まれたブロックでも、折り返しを正しく判定するため。
  for (const g of groups.values()) {
    let start = 0;
    const flush = (end: number) => {
      const block = g.lines.slice(start, end);
      let right = g.right;
      let left = g.left;
      if (block.length >= 3) {
        const blockRight = maxOf(block.map((l) => l.x1));
        const width = blockRight - minOf(block.map((l) => l.x0));
        const em = median(block.map((l) => l.size));
        // そのブロックの右端で実際に折り返している（複数の行が同じ位置まで届いている）ときだけ採用する
        const reaching = block.filter((l) => l.x1 >= blockRight - 0.75 * em).length;
        if (width >= 0.6 * (g.right - g.left) && reaching >= 2) {
          right = robustRight(block);
          left = modeLeft(block);
        }
      }
      for (const l of block) {
        l.right = right;
        l.left = left;
      }
      start = end;
    };
    for (let i = 1; i < g.lines.length; i++) {
      const a = g.lines[i - 1];
      const b = g.lines[i];
      const gap = gapRatio(a, b);
      if (!sameSize(a.size, b.size) || gap > 1.3 || gap <= 0) flush(i);
    }
    flush(g.lines.length);
  }

  // 中央揃えの行に印を付ける
  for (const g of groups.values()) {
    for (let i = 1; i < g.lines.length; i++) {
      const a = g.lines[i - 1];
      const b = g.lines[i];
      if (a.solo || b.solo || a.mono || b.mono || a.pre || b.pre) continue;
      if (b.y <= a.y || !strongCenteredPair(a, b)) continue;
      a.centered = true;
      b.centered = true;
    }
    g.centered = g.lines.length >= 3 && g.lines.filter((l) => l.centered).length >= g.lines.length / 2;
  }

  // 行ごとに改行して組まれた文章に印を付ける
  for (const g of groups.values()) g.unwrapped = isUnwrapped(g);

  // 端末からコピーした行は、画面の右端（いちばん長い行の終わり）を版面の右端とする。
  // 字下げされた行も、折り返すのは同じ右端
  for (const g of groups.values()) {
    const mono = g.lines.filter((l) => l.mono && !l.pre);
    if (mono.length === 0) continue;
    const longest = maxOf(mono.map((l) => l.x1));
    const right = isHardWrapped(g.lines, longest) ? longest : Math.max(MIN_TERMINAL_COLUMNS * COL, longest);
    const reaching = mono.filter((l) => l.x1 === right);
    for (const l of mono) {
      l.right = right;
      l.left = 0;
    }
    // いちばん長い行が 1 つだけで、その次の行へ文が続いていない（その行で段落が終わっている）なら、
    // その行が右端まで届いていたとは言えない
    if (reaching.length === 1) {
      const [longest] = reaching;
      const next = g.lines[g.lines.indexOf(longest) + 1];
      const wrapped =
        next?.mono && !next.pre && next.y === longest.y + 1 && next.x0 >= longest.x0 && !markerKind(next.text);
      longest.sole = true;
      longest.longest = !wrapped;
    }
    g.unwrapped = false;
    g.spaced = spacingHabit(mono.map((l) => l.text));
    markCode(mono);
  }
  measureLeads(work);
  return work;
}

/** 端末の 1 桁の幅（全角 1 字 = 1） */
const COL = 0.5;
const cols = (em: number) => Math.round(em / COL);

/**
 * 端末の幅として見込む、いちばん小さい桁数。
 * 短い行しかないと、画面の右端がどこかは分からない。いちばん長い行を右端とすると、
 * 短い行が 2 つ並んでいるだけでも「右端まで届いて折り返した」ことになってしまう。
 */
const MIN_TERMINAL_COLUMNS = 40;

/**
 * いちばん長い行の終わりが、画面の右端だと言えるか（幅の狭い画面で、MIN_TERMINAL_COLUMNS に満たないとき）。
 * 和文は、字のあいだに空白を置かない。いちばん長い行と同じ長さ（全角の字が入らずに 1 桁余ることがある）で終わる行が、
 * かな・漢字のあいだで次の行へ続いているところが 2 つ以上あれば、そこが右端で、文の途中で折り返している。
 */
function isHardWrapped(lines: WorkLine[], longest: number): boolean {
  const kana = new RegExp(KANA_KANJI);
  let cut = 0;
  lines.forEach((l, i) => {
    const next = lines[i + 1];
    if (!next || !l.mono || l.pre || !next.mono || next.pre || next.y !== l.y + 1) return;
    if (l.x1 < longest - COL || markerKind(next.text)) return;
    if (kana.test(lastChar(l.text) ?? '') && kana.test(firstChar(next.text) ?? '')) cut++;
  });
  return cut >= 2;
}

/**
 * コードのまとまりに印を付ける。
 * 空行で区切られたまとまりのうち、半分以上の行が ; { } で終わっているものは、コード。
 * 文章の行が、折り返しの位置でこれらの字で終わることは、ほとんどない。
 */
function markCode(lines: WorkLine[]): void {
  let block: WorkLine[] = [];
  const flush = () => {
    const ended = block.filter((l) => /[;{}]$/.test(l.text)).length;
    if (block.length >= 2 && ended * 2 >= block.length) for (const l of block) l.code = true;
    block = [];
  };
  for (const l of lines) {
    const prev = block[block.length - 1];
    if (prev && l.y !== prev.y + 1) flush();
    block.push(l);
  }
  flush();
}

/** 行の終わりから画面の右端までの桁数。 */
const monoRoom = (l: WorkLine) => cols(l.right - l.x1);

/** 行が画面の右端まで埋まっているか（次の字が入る桁が残っていない）。 */
function isFullMono(l: WorkLine, next: WorkLine): boolean {
  const ch = firstChar(next.text);
  return monoRoom(l) < (ch ? charColumns(ch) : 1);
}

/** 行頭の、空白で区切られたひとかたまりの桁数を測る。 */
function measureLeads(lines: WorkLine[]): void {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.mono || l.pre) continue;
    const chunk = /^\S*/.exec(l.text)![0];
    l.lead = columns(chunk);
    const next = lines[i + 1];
    // かたまりが行の終わりまで続き、右端で切れて、次の行の同じ位置から続いている
    const continued =
      chunk.length === l.text.length &&
      next !== undefined &&
      next.mono &&
      !next.pre &&
      next.group === l.group &&
      next.y === l.y + 1 &&
      next.x0 === l.x0 &&
      isFullMono(l, next);
    if (continued) l.lead += next.lead;
  }
}

/**
 * 行頭の、どんな道具でも途中で折り返さないひとかたまりの桁数。
 * 開き括弧、そのあとの英数字の語（和文なら 1 字）、行頭に来られない約物（閉じ括弧や句読点）。
 */
function unbreakableColumns(text: string): number {
  const unit = /^[（「『【〔《〈([]*(?:[!-~]+|.)?[、。，．）」』】〕》〉！？ー々ゃゅょっャュョッ)\]]*/u.exec(text);
  return columns(unit ? unit[0] : '');
}

/**
 * 前の行の残りの桁に、次の行の頭のかたまりが入ったはずか（入ったはずなら、折り返しではなく、意図した改行）。
 * 端末で動く道具の多くは、空白で区切った語の単位で折り返す。1 行より長いかたまり（空白のない和文など）は、
 * 右端で切って次の行へ送るが、次の行から始めたほうが切る回数が減るときは、行を改めてから始める。
 */
function monoFits(a: WorkLine, b: WorkLine): boolean {
  // 和文の字のあいだでも折り返す道具では、行頭の分けられないひとかたまりが入らなければ、行が変わる
  if (unbreakableColumns(b.text) > monoRoom(a)) return false;
  // 語のあいだの空白に 1 桁使う
  const room = monoRoom(a) - 1;
  if (room <= 0) return false;
  // 画面の右端を b の長さから決めているときは、b がどこで終わっていても「右端まで届いた」ことになり、
  // その前の行は、どれも折り返したように見える。b よりずっと短い行（見出しなど）は、折り返しとみなさない
  if (b.longest && a.x1 - a.x0 < 0.4 * (b.x1 - b.x0)) return true;
  const width = cols(a.right - b.x0);
  if (b.lead <= width) return b.lead <= room;
  // 1 行に入らない長さの語（URL など）は、行を改めてから始める道具もある。前の行に入ったはずだとは言えない
  if (startsWithLongWord(b)) return false;
  // 残りが 1 字ぶんほどしかなければ、長いかたまりをそこから始めることはない（行頭に来られない字の調整と区別できない）
  if (room < 4) return false;
  return Math.floor((b.lead - 1) / width) >= 1 + Math.floor((b.lead - room - 1) / width);
}

/** 行頭の語が、半角の字だけでできていて（URL やパスなど）、1 行に入らない長さか。 */
function startsWithLongWord(b: WorkLine): boolean {
  return /^[!-~]+(?: |$)/.test(b.text) && b.lead > cols(b.right - b.x0);
}

/** 端末からコピーした行の並びで、行 a と行 b のあいだをどうするか。null ならつなぐ。 */
function decideMono(para: Paragraph, a: WorkLine, b: WorkLine): Break | null {
  if (a.group !== b.group || b.y <= a.y) return 'auto';
  if (gapRatio(a, b) > 1.3) return 'blank';
  // 句読点や閉じ括弧だけの行は、前の行に入らなかった残り
  if (LONE_CLOSING.test(b.text) && !a.code) return null;
  const first = para.lines[0];
  // 箇条書きの続きの行は、印の幅だけ字下げされる
  const hang = columns(first.text.slice(0, hangingMarkerLength(first.text)));
  // コードの行は、右端まで届いていても、次の行とつながない
  if (a.code && b.code) return 'line';
  const offset = cols(b.x0 - first.x0) - hang;
  // 項目の続きの行を字下げせず、印と同じ位置から始める道具もある（Claude Code など）。
  // 印で始まらない行が、印と同じ位置から始まっていれば、その項目の続きかもしれない
  const flush = hang > 0 && !markerKind(b.text) ? cols(b.x0 - first.x0) : -1;
  // 前の行がちょうど右端まで埋まって折り返すと、語のあいだの空白が次の行の頭に残ることがある
  const spaceBefore = (offset === 1 || flush === 1) && monoRoom(a) === 0;
  const continues = offset === 0 || flush === 0 || spaceBefore;
  const fits = !spaceBefore && monoFits(a, b);
  if (markerKind(b.text)) {
    // 同じ深さの、次の項目
    if (hang > 0 && b.x0 === first.x0) return 'line';
    // Markdown の箇条書きの印（- や 1. のあとに空白）で始まる行は、入れ子の項目
    if (hangingMarkerLength(b.text) > 0) return 'line';
    // それ以外の印は、折り返した行の頭が、たまたま同じ字で始まっただけのことがある（「・」など）
    if (!continues || fits || endsClause(a.text)) return 'line';
  }
  if (!continues || fits) return 'line';
  // 空白のない半角の語（ファイルの名前など）が、前の行のすぐ下に 1 行で置かれている。
  // 次の行の語が入らなかったように見えても、同じように並べた次の行とみなす
  if (para.lines.length === 1 && para.before === 'line' && /^[!-~]+$/.test(a.text) && !isFullMono(a, b)) return 'line';
  // 1 行に入らない長さの語（URL など）が、文の終わりのあとで行を改めて始まっていれば、意図した改行
  if (startsWithLongWord(b) && endsClause(a.text)) return 'line';
  // 和文は、字のあいだに空白を置かない（語の単位で折り返す道具でも、空白のないところでは行を変えない）。
  // 和文どうしの境目で、右端まで余裕があるのに行が変わっていれば、意図した改行
  const room = monoRoom(a);
  const betweenWide = !spaceBefore && isCJK(lastChar(a.text)) && isCJK(firstChar(b.text));
  if (betweenWide && room >= 5 && unbreakableColumns(b.text) <= room) return 'line';
  // 画面の右端を a の長さから決めているときは、a が右端まで届いていたとは言い切れない。
  // 文が終わり、次の行が和文で始まっていれば、意図した改行とみなす
  if (betweenWide && a.sole && /[。！？][」』）】〕》〉]*$/.test(a.text)) return 'line';
  b.spaceBefore = spaceBefore;
  return null;
}

/** 端末からコピーした行をつなぐ。 */
function joinMono(body: string, a: WorkLine, b: WorkLine): string {
  const la = lastChar(body);
  const fb = firstChar(b.text);
  if (la === '\u00ad') return body.slice(0, -1) + b.text;
  if (b.spaceBefore) return body + ' ' + b.text;
  const wideA = isCJK(la);
  const wideB = isCJK(fb);
  if (wideA || wideB) {
    if (wideA && wideB) return body + b.text;
    // 和文と英数字の境目。折り返しの位置にあった空白は消えているので、その文章の書き方に合わせる
    const [wide, ascii] = wideA ? [la, fb] : [fb, la];
    if (!wide || !ascii || !new RegExp(KANA_KANJI).test(wide)) return body + b.text;
    const { spaced } = a.group;
    let habit: boolean;
    if (/[0-9]/.test(ascii)) habit = spaced.digit;
    // 半角の句読点のあとに和文が続くところ。行が右端まで埋まっていれば、語の途中で切れただけかもしれない
    else if (new RegExp(ASCII_PUNCT).test(ascii)) habit = wideB && spaced.punct && !isFullMono(a, b);
    // 英字と、そのほかの半角の記号（パスの / や括弧など）
    else habit = /[!-~]/.test(ascii) && spaced.alpha;
    return habit ? body + ' ' + b.text : body + b.text;
  }
  if (/\S[\u2013\u2014/]$/.test(body)) return body + b.text;
  // 端末は、折り返しのためにハイフンを足さない。行末のハイフンは、もとからある
  if (/[A-Za-z0-9][-\u2010]$/.test(body)) return body + b.text;
  // 1 行に入らない長さの語（URL など）は、右端で切られる。行が右端まで埋まっていて、
  // 前後を合わせると 1 行より長ければ、語の途中
  const word = columns(/\S*$/.exec(a.text)![0]) + b.lead;
  if (isFullMono(a, b) && word > cols(a.right - b.x0)) return body + b.text;
  return body + ' ' + b.text;
}

/**
 * 句読点や閉じ括弧だけの行（前の行に入らなかった残り）の大きさを、前の行にそろえる。
 * 画像から読み取ると、その行の高さは句点の形の高さになり、前の行とは大きさの違う別の文章に見えてしまう。
 */
function sizeLonePunctuation(lines: Line[]): Line[] {
  return lines.map((l, i) => {
    const prev = lines[i - 1];
    if (!prev || l.mono || l.pre || prev.pre || !LONE_CLOSING.test(l.text)) return l;
    if (prev.page !== l.page || prev.col !== l.col || l.y <= prev.y || l.y - prev.y > 2.5 * prev.size) return l;
    return { ...l, size: prev.size };
  });
}

/** Markdown の箇条書きのうち、線や記号 1 字の印（- * +）。番号（1. など）は、組まれた文書でもふつうに使うので含めない */
const DASH_ITEM = /^[-–—−*+]\s/;

/**
 * 画面を写した画像で、箇条書きの項目が、語の単位で折り返されているか。
 * 端末などの等幅の画面は、空白で区切った語の単位で折り返す。空白のない和文は、ひとかたまりで次の行へ送られるので、
 * 前の行が右端のずっと手前で終わっていても、折り返し。次の行の頭のかたまりが、前の行の残りに入らないときに、そうみなす。
 */
function wrapsInItem(para: Paragraph, a: WorkLine, b: WorkLine): boolean {
  const first = para.lines[0];
  if (!a.ocr || !b.ocr || !DASH_ITEM.test(first.text) || markerKind(b.text)) return false;
  // 続きの行は、印の幅だけ字下げされて、項目の文の頭にそろう
  const hang = (b.x0 - first.x0) / first.size;
  if (hang < 0.5 || hang > 2.5) return false;
  if (a !== first && Math.abs(b.x0 - a.x0) > 0.5 * a.size) return false;
  const chunk = /^\S*/.exec(b.text)![0];
  const whole = textWidthEm(b.text);
  const width =
    chunk.length === b.text.length || whole <= 0 ? b.x1 - b.x0 : ((b.x1 - b.x0) * textWidthEm(chunk)) / whole;
  // 語のあいだの空白に、半角 1 字ぶんを使う
  return width > a.right - a.x1 - 0.5 * a.size;
}

/**
 * 行ごとに改行して組まれた和文かどうか。
 * 紙面の幅で折り返した文章なら、長い行がいくつも同じ右端まで届く。文の終わりには句点が打たれる。
 * 句点がひとつもなく、右端のそろった長い行もなければ、行の終わりはどれも書き手が決めた改行。
 */
function isUnwrapped(g: Group): boolean {
  if (g.lines.length < 3) return false;
  const text = g.lines
    .filter((l) => !l.pre)
    .map((l) => l.text)
    .join('');
  if (!isMostlyCJK(text) || /[。．]/.test(text)) return false;
  const width = maxOf(g.lines.map((l) => l.x1)) - minOf(g.lines.map((l) => l.x0));
  // 短い行は、右寄せで右端に届いていることがある（「敬白」「以上」など）。折り返しの手がかりにしない。
  const long = g.lines.filter((l) => l.x1 - l.x0 >= 0.4 * width);
  const punctuated = /[、，]/.test(text);
  if (long.length === 0) return !punctuated;
  const right = maxOf(long.map((l) => l.x1));
  const em = median(long.map((l) => l.size));
  if (long.filter((l) => l.x1 >= right - 0.5 * em).length >= 2) return false;
  if (!punctuated) return true;
  // 読点は使っているのに句点がない文章（「〜です」で行を終える挨拶状など）。
  // 文の区切りでもないところで、右端のずっと手前で終わる行がいくつもあれば、行ごとに改行して書かれている。
  const early = g.lines.slice(0, -1).filter((l) => right - l.x1 >= 3 * em && !endsClause(l.text));
  return early.length >= 2;
}

/** 行 a が版面の右端に届かずに終わっているか（＝意図した改行か）。 */
function isShort(a: WorkLine, b: WorkLine, source: SourceKind): boolean {
  const em = a.size;
  const room = (a.right - a.x1) / em;
  // 文字幅の見積もりを、次の行の実際の幅で補正する（書体による幅の違いを吸収する）
  const estimated = textWidthEm(b.text);
  const scale = estimated > 0 ? Math.min(1.5, Math.max(0.7, (b.x1 - b.x0) / b.size / estimated)) : 1;
  const token = ((firstTokenWidthEm(b.text) + 0.3) * scale * b.size) / em + 0.1;
  const width = (a.right - a.left) / em;
  // 版面の半分にも満たない行は、右寄せや中央寄せで右端に届いていても折り返しではない
  if (a.x1 - a.x0 < 0.4 * (a.right - a.left)) return true;
  const cjk = isCJK(firstChar(b.text)) || isCJK(lastChar(a.text));
  if (source === 'text') {
    // 座標がなく文字数からの見積もりなので、見積もりの誤差のぶん余裕を多めにとる
    if (cjk) return room > Math.max(3, token + 1);
    if (room > Math.max(token + 0.05 * width, 0.1 * width)) return true;
    return endsSentence(a.text) && /^[A-Z0-9"“(\[]/.test(b.text) && room > Math.max(token + 0.03 * width, 0.05 * width);
  }
  // 文字認識の結果は位置が粗いので、余裕を多めにとる
  const fuzz = a.ocr ? 0.25 * token + 0.75 : 0;
  // 文が終わっていて、次の行の先頭がその余白に収まったはずなら、意図した改行
  if (endsSentence(a.text) && room > token + 0.5 + fuzz) return true;
  return room > Math.max(cjk ? 2 : 1, token) + fuzz;
}

function decide(para: Paragraph, a: WorkLine, b: WorkLine, source: SourceKind): Break | null {
  const em = b.size;
  const sizeChanged = !sameSize(a.size, b.size);
  const short = isShort(a, b, source);
  const marker = markerKind(b.text);
  const startsList = marker === 'bullet' || (marker === 'number' && (endsClause(a.text) || short));
  const sameFlow = a.group === b.group && b.y > a.y;

  // コードや表の行は、前後の行とつながない
  if (a.pre || b.pre) {
    // 画像から読み取った表は、前後の文章と空行で分ける（Markdown の表として読めるように）
    if (!a.cells !== !b.cells) return 'blank';
    // 見出しの行から、別の表が始まる（ページをまたいで表が続くときも、ページごとに 1 つの表として書く）
    if (a.cells && b.head) return 'blank';
    if (!sameFlow) return 'auto';
    return gapRatio(a, b) > 1.3 ? 'blank' : 'line';
  }
  if (a.mono && b.mono) return decideMono(para, a, b);

  if (a.solo || b.solo) {
    if (!sameFlow) return 'auto';
    return gapRatio(a, b) > 1.3 ? 'blank' : 'line';
  }

  if (!sameFlow) {
    // 同じページで上下に並ぶ別のまとまり（全幅の題と、その下の段組など）は、行間で空行かどうかを決める
    const stacked = a.page === b.page && b.y > a.y && a.x0 < b.x1 && b.x0 < a.x1;
    const br: Break = stacked ? (gapRatio(a, b) > 1.3 ? 'blank' : 'line') : 'auto';
    // ページや段の切り替わり。行間の情報がないので、前の行が右端まで届いていて、
    // 次の行が字下げも箇条書きもなく始まるなら、文章が続いているとみなす。
    if (sizeChanged || short || startsList) return br;
    if ((b.x0 - b.left) / em > 0.5 && !markerKind(para.lines[0].text)) return br;
    return stacked && br === 'blank' ? br : null;
  }

  const gap = gapRatio(a, b);
  // 句読点や閉じ括弧だけの行は、前の行に入らなかった残り
  if (gap <= 1.3 && LONE_CLOSING.test(b.text)) return null;
  const indent = (b.x0 - a.x0) / em;
  // 中央揃えの行どうしは、右端に届いているかどうかに関係なく、そのままの改行を残す
  const bothCentered = a.centered && b.centered ? sameCenter(a, b) : (a.centered || b.centered) && centeredPair(a, b);
  if (gap > 1.3) {
    // 段落の途中に図表が割り込んだ場合だけはつなぐ
    const interrupted =
      gap > 2.5 &&
      !short &&
      !sizeChanged &&
      !marker &&
      !bothCentered &&
      !a.group.unwrapped &&
      Math.abs(indent) < 0.5 &&
      !endsClause(a.text) &&
      // 続きの行は、右端まで届いているか、そこで文が終わっている。どちらでもない行は、見出しなど、別のもの
      (b.right - b.x1 <= 2 * em || endsSentence(b.text));
    if (interrupted) return null;
    // 字下げでも段落を示している文書では、段落間の少しの空きは飾りなので空行にしない。
    // 字下げのない文書では、行間の空きだけが段落の印なので空行として残す。
    const firstLineIndent = (b.x0 - b.left) / em;
    return !sizeChanged && firstLineIndent > 0.5 && firstLineIndent < 3 && gap < 1.75 ? 'line' : 'blank';
  }
  if (!sizeChanged && wrapsInItem(para, a, b)) return null;
  if (sizeChanged || short || startsList || a.group.unwrapped) return 'line';
  if (bothCentered && !markerKind(para.lines[0].text)) return 'line';
  if (indent > 0.5) {
    // 箇条書きや文献リストの 2 行目以降がぶら下がっている場合は続き。それ以外は字下げで始まる新しい段落。
    if (markerKind(para.lines[0].text)) return null;
    if (para.lines.length === 1 && !endsClause(a.text)) return null;
    return 'line';
  }
  if (indent < -0.3 && para.lines.length === 1 && markerKind(a.text)) {
    // 箇条書きの項目の続きは、印より左からは始まらない。印より左から始まる行は、箇条書きのあとの本文。
    return 'line';
  }
  if (indent < -0.5 && para.lines.length >= 2) {
    // ぶら下げの続き行から左へ戻った：新しい項目・段落
    return 'line';
  }
  if (
    para.lines.length === 1 &&
    Math.abs(indent) <= 0.5 &&
    (a.x0 - a.left) / em > 0.5 &&
    (b.x0 - b.left) / em > 0.5 &&
    endsSentence(a.text)
  ) {
    // 1 行で終わる段落が続く場合（どちらも字下げで始まっている）
    return 'line';
  }
  return null;
}

function isMostlyCJK(text: string): boolean {
  let cjk = 0;
  let total = 0;
  for (const ch of text) {
    if (ch === ' ') continue;
    total++;
    if (isCJK(ch)) cjk++;
  }
  return total > 0 && cjk / total >= 0.3;
}

function joinText(a: string, b: string, options: Options, ocr = false): string {
  if (a === '') return b;
  const la = lastChar(a);
  const fb = firstChar(b);
  if (la === '\u00ad') return a.slice(0, -1) + b;
  // 画像から読み取った和文で、数字の途中で行が変わっているところ（幅の狭い画面は、数の途中でも折り返す）。
  // 和文では、別々の数を空白だけで区切って並べることは少ない
  if (ocr && /[0-9]$/.test(a) && /^[0-9]/.test(b) && isMostlyCJK(a) && isMostlyCJK(b)) return a + b;
  if (/[A-Za-z\u00c0-\u024f][-\u2010]$/.test(a)) {
    if (options.dehyphenate && /^[a-z\u00df-\u00ff]/.test(b)) return a.slice(0, -1) + b;
    return a + b;
  }
  if (isCJK(la) || isCJK(fb)) return a + b;
  if (/\S[\u2013\u2014/]$/.test(a)) return a + b;
  return a + ' ' + b;
}

function indentPrefix(para: Paragraph, options: Options): string {
  if (!options.keepIndent) return '';
  const first = para.lines[0];
  if (first.pre) return '';
  if (first.mono) {
    // 端末からコピーした文章では、入れ子の箇条書きや引用の字下げを、そのまま残す
    return first.spaceBefore ? '' : ' '.repeat(cols(first.x0));
  }
  // 箇条書きは、印が段落の始まりを示している。本文より右から始まっていても、字下げは付けない。
  if (markerKind(first.text) === 'bullet') return '';
  // 中央揃えの行の左の空きは、字下げではない
  if (first.centered && first.group.centered) return '';
  if (!isMostlyCJK(para.lines.map((l) => l.text).join(''))) return '';
  const rest = para.lines.slice(1).filter((l) => l.group === first.group);
  const base = rest.length ? minOf(rest.map((l) => l.x0)) : first.left;
  const indent = (first.x0 - base) / first.size;
  if (indent < 0.6 || indent > 2.6) return '';
  return indent < 1.6 ? '\u3000' : '\u3000\u3000';
}

export function reflowLines(input: Line[], options: Options, source: SourceKind): ReflowResult {
  const normalized = input.map((l) => normalize(l, options, source)).filter((l): l is Line => l !== null);
  const lines = buildGroups(sizeLonePunctuation(normalized), source);
  const stats = { lines: lines.length, paragraphs: 0, joined: 0, removed: 0 };
  if (lines.length === 0) return { text: '', stats };

  const paragraphs: Paragraph[] = [{ lines: [lines[0]], before: null }];
  for (let i = 1; i < lines.length; i++) {
    const para = paragraphs[paragraphs.length - 1];
    const decided = decide(para, lines[i - 1], lines[i], source);
    // つながない設定では、つなぐはずだった行のあいだに改行を残す
    const br = options.joinLines ? decided : (decided ?? 'line');
    if (br === null) {
      para.lines.push(lines[i]);
      stats.joined++;
    } else {
      paragraphs.push({ lines: [lines[i]], before: br });
    }
  }

  // ページや段の切り替わりで段落が変わった箇所は、その文書でふつうの段落の区切り方に合わせる
  let blank = 0;
  let single = 0;
  for (let i = 1; i < paragraphs.length; i++) {
    const prev = paragraphs[i - 1];
    const cur = paragraphs[i];
    if (cur.before === 'auto' || prev.lines.length < 2 || markerKind(cur.lines[0].text)) continue;
    if (!endsSentence(prev.lines[prev.lines.length - 1].text)) continue;
    if (cur.before === 'blank') blank++;
    else single++;
  }
  const autoBreak: Break = blank > single ? 'blank' : 'line';

  let text = '';
  for (const para of paragraphs) {
    let body = '';
    para.lines.forEach((l, i) => {
      const prev = para.lines[i - 1];
      body =
        prev?.mono && l.mono
          ? joinMono(body, prev, l)
          : joinText(body, l.text, options, prev?.ocr === true && l.ocr === true);
    });
    const br = para.before === 'auto' ? autoBreak : para.before;
    const [first] = para.lines;
    // コードの中の空行は、設定にかかわらず、その数のまま書き出す
    if (br !== null && first.gap) text += '\n'.repeat(first.gap + 1);
    else if (br !== null) text += br === 'blank' && options.keepBlankLines ? '\n\n' : '\n';
    if (first.cells) body = tableRow(first.cells, first.head === true, options, first.ocr === true);
    else if (options.wideSymbols && first.ocr) body = widenSymbols(body);
    text += indentPrefix(para, options) + body;
  }
  stats.paragraphs = paragraphs.length;
  return { text, stats };
}
