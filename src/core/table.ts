/**
 * 罫線で描いた表を読み取り、Markdown の表に書き直す。
 *
 * 端末で動く道具（AI の CLI など）は、Markdown の表を、罫線（┌─┬─┐ │ ├─┼─┤ └─┴─┘）で描く。画面の幅に
 * 入らないときは、セルの中の文章を折り返し、1 件を何行にも分けて描く。そのままコピーすると、
 * - セルの中の折り返しが残る（1 件が何行にも割れる）
 * - 等幅でない書体で表示する場所では、罫線がそろわない
 * そこで、セルの中の折り返しをつなぎ、もとの Markdown の表に戻す。
 */
import { isCJK, spacingHabit } from './chars';
import type { SpacingHabit } from './chars';
import { columns } from './terminal';

/** 縦の罫線 */
const BAR = /[│┃║]/u;
const BARS = /[│┃║]/gu;

/** 横の罫線だけの行（上端・下端・件と件のあいだ） */
const isBorder = (text: string) => /^[\u2500-\u257f]{3,}$/u.test(text) && !BAR.test(text);
/** セルの並んだ行 */
const isCells = (text: string) => /^[│┃║].*[│┃║]$/u.test(text);

interface Fragment {
  /** 前後の空白を除いた中身 */
  text: string;
  /** 中身の前の空白の数 */
  lead: number;
  /** 縦の罫線のあいだの桁数（余白を含む） */
  inner: number;
}

/** 罫線のあいだに描かれた 1 行（セルごとの中身） */
type Row = Fragment[];

interface Column {
  /** 中身を置ける桁数 */
  width: number;
  /** 左の余白 */
  pad: number;
}

const firstToken = (text: string) => /^\S*/.exec(text)![0];
const lastToken = (text: string) => /\S*$/.exec(text)![0];
const firstColumns = (text: string) => columns(Array.from(text)[0] ?? '');

/** その行の残りの桁数。余白より多い行頭の空白は、中身の一部として数える */
const roomOf = (cell: Fragment, column: Column) =>
  column.width - Math.max(0, cell.lead - column.pad) - columns(cell.text);

/** パス・URL・識別子などに使う、語のつなぎの記号 */
const LINKED = /[/\\._:=@#]/;

/**
 * 列の幅いっぱいまで埋まった行と次の行が、1 つの語の途中で切られたものに見えるか（どちらも半角のとき）。
 * 列の幅より長い語（URL やパスなど）は、右端で切られる。ただし、ちょうど右端で終わった語と、形の上では見分けられない。
 * 切れ目の形が、語の途中らしいときだけ、語の途中とみなす。
 * @param head これまでにつないだ文章の、最後の語
 * @param next 次の行
 */
function splitsWord(head: string, next: string, width: number): boolean {
  const tail = firstToken(next);
  if (columns(head + tail) <= width) return false;
  // URL は長いので、右端で切られていることのほうが多い
  if (head.includes('://')) return true;
  // 語のつなぎの記号や開き括弧で終わる語はない。端末は、折り返しのためにハイフンを足さない
  if (/[/\\_=&#@~+([{]$/.test(head) || /[A-Za-z0-9]-$/.test(head)) return true;
  // 閉じ括弧や区切りの記号で始まる語はない
  if (/^[,;)\]}!?%]/.test(tail)) return true;
  // 数字の途中
  if (/[0-9]$/.test(head) && /^[0-9]/.test(tail)) return true;
  if (!LINKED.test(head.slice(0, -1))) return false;
  // パスや識別子の途中：後ろにもつなぎの記号がある、拡張子の前で切れている、拡張子などの残りだけが次の行にある
  if (LINKED.test(tail) || (head.endsWith('.') && /^[a-z0-9]/.test(tail)) || /^[A-Za-z0-9]{1,3}$/.test(next))
    return true;
  // ファイル名のあとの行番号（file.ts:42）
  return head.endsWith(':') && /^[0-9]/.test(tail);
}

/**
 * 折り返されたセルの 2 つの行をつなぐ。
 * 折り返しは、空白で区切った語の単位で起きる。行に余りがあるのに次の行へ移っていれば、そこには空白があった。
 * 余りがないときは、語の途中で切られた（和文や、列の幅より長い語）のかもしれない。
 */
function joinFragments(body: string, a: Fragment, b: Fragment, column: Column, habit: SpacingHabit): string {
  if (body.endsWith('\u00ad')) return body.slice(0, -1) + b.text;
  if (roomOf(a, column) >= firstColumns(b.text)) return body + ' ' + b.text;
  // ここからは、行が列の幅いっぱいまで埋まっている。
  // 折り返しの位置にあった空白が、次の行の頭に残っていることがある
  if (b.lead === column.pad + 1) return body + ' ' + b.text;
  const la = Array.from(a.text).at(-1) ?? '';
  const fb = Array.from(b.text)[0] ?? '';
  if (isCJK(la) && isCJK(fb)) return body + b.text;
  if (isCJK(la) || isCJK(fb)) {
    // 和文と英数字の境目。折り返しの位置に空白があったかどうかは見えないので、その文章の書き方に合わせる
    const ascii = isCJK(la) ? fb : la;
    const spaced = /[A-Za-z]/.test(ascii) ? habit.alpha : /[0-9]/.test(ascii) && habit.digit;
    return spaced ? body + ' ' + b.text : body + b.text;
  }
  return splitsWord(lastToken(body), b.text, column.width) ? body + b.text : body + ' ' + b.text;
}

/**
 * 罫線のあいだに何行か並んでいるとき、それが「折り返された 1 件」ではなく、別々の件に見えるか。
 * どの行のどのセルにも中身があり、上の行の余りに、下の行の頭の語が入ったはずのところがあれば、折り返しではない。
 */
function looksLikeSeparateRows(rows: Row[], cols: Column[]): boolean {
  if (rows.some((row) => row.some((cell) => cell.text === ''))) return false;
  for (let i = 1; i < rows.length; i++) {
    for (let c = 0; c < cols.length; c++) {
      if (columns(firstToken(rows[i][c].text)) + 1 <= roomOf(rows[i - 1][c], cols[c])) return true;
    }
  }
  return false;
}

const escapeCell = (text: string) => text.replace(/\|/g, '\\|');

/** Markdown の表の 1 行 */
export const markdownRow = (cells: string[], indent = '') =>
  `${indent}|${cells.map((cell) => (cell === '' ? ' ' : ` ${escapeCell(cell)} `)).join('|')}|`;

/** Markdown の表の、見出しの下の区切り */
export const markdownRule = (columns: number, indent = '') => markdownRow(Array<string>(columns).fill('---'), indent);

/** Markdown の表にする。最初の行を見出しにする。 */
export function markdownTable(rows: string[][], indent = ''): string[] {
  const [head, ...body] = rows;
  return [markdownRow(head, indent), markdownRule(head.length, indent), ...body.map((row) => markdownRow(row, indent))];
}

/**
 * セルの中の行をつなぐ（行の位置しか手がかりがないとき。画像から読み取った表）。
 * 和文どうし、和文と英数字のあいだは詰め、英数字どうしは空白で区切る。
 */
export function joinCellLines(lines: string[]): string {
  let body = '';
  for (const text of lines.map((line) => line.trim()).filter(Boolean)) {
    const glue = body === '' || isCJK(Array.from(body).at(-1)) || isCJK(Array.from(text)[0]) ? '' : ' ';
    body += glue + text;
  }
  return body;
}

/** ひとまとまりの行（罫線とセルの行が、空行なしで続いたもの）を表として読む。表でなければ null。 */
function readTable(block: string[], habit: SpacingHabit, keepIndent: boolean): string[] | null {
  const texts = block.map((row) => row.trim());
  if (!isBorder(texts[0]) || !isBorder(texts[texts.length - 1])) return null;

  // 横の罫線で区切られた、行のまとまり。最初のまとまりが見出し
  const segments: Row[][] = [];
  let current: Row[] | null = null;
  let count = 0;
  for (const text of texts) {
    if (isBorder(text)) {
      current = null;
      continue;
    }
    const cells = text.split(BARS).slice(1, -1);
    // セルの数がそろわない（中身に縦の罫線がある、行が途中で切れている）ときは、読み取らない
    if (count && cells.length !== count) return null;
    count = cells.length;
    if (!current) segments.push((current = []));
    current.push(cells.map((cell) => ({ text: cell.trim(), lead: /^ */.exec(cell)![0].length, inner: columns(cell) })));
  }
  // 列が 1 つだけのものは、表ではなく枠。見出しと中身を分ける罫線がないものも、表として読まない
  if (count < 2 || segments.length < 2) return null;

  const all = segments.flat();
  const cols: Column[] = Array.from({ length: count }, (_, c) => {
    const filled = all.map((row) => row[c]).filter((cell) => cell.text !== '');
    const pad = Math.min(...filled.map((cell) => cell.lead), Infinity);
    // 罫線のあいだの桁数から、左右の余白を引く。右の余白は、左と同じとみなす。中央や右に寄せた列では、
    // 余白を大きく見積もることになるので、いちばん長い行の桁数より小さくはしない
    const width = Math.max(0, ...filled.map((cell) => Math.max(columns(cell.text), cell.inner - 2 * pad)));
    return { width, pad };
  });

  const merge = (rows: Row[]): string[] =>
    cols.map((column, c) => {
      let body = '';
      let prev: Fragment | null = null;
      for (const row of rows) {
        const cell = row[c];
        if (cell.text === '') continue;
        body = prev ? joinFragments(body, prev, cell, column, habit) : cell.text;
        prev = cell;
      }
      return body;
    });

  const [head, ...body] = segments;
  // 件と件のあいだに罫線を引く表（罫線のあいだが 1 件）では、罫線のあいだに並んだ行は、折り返された 1 件。
  // 見出しの下にしか罫線のない表では、1 行が 1 件（セルが折り返されていても、どこまでが 1 件か分からない）
  const ruled = body.length >= 2;
  const records = body.flatMap((rows) =>
    ruled && !looksLikeSeparateRows(rows, cols) ? [merge(rows)] : rows.map((row) => merge([row])),
  );

  return markdownTable([merge(head), ...records], keepIndent ? /^\s*/.exec(block[0])![0] : '');
}

/**
 * 罫線で描いた表を、Markdown の表に書き直す。表として読み取れないもの（枠、図、形のくずれた表）は、そのまま残す。
 * @param keepIndent 表の字下げを残す（箇条書きの中の表など）。行頭の空白が、画面の左の余白かもしれないときは、残さない
 */
export function restoreTables(rows: string[], keepIndent = true): string[] {
  if (!rows.some((row) => isBorder(row.trim()))) return rows;
  // 表だけを貼り付けたときは、手がかりが少ない。1 か所でも空白を入れて書いていれば、その書き方に合わせる
  const habit = spacingHabit(rows, true);
  const out: string[] = [];
  let i = 0;
  while (i < rows.length) {
    if (!isBorder(rows[i].trim())) {
      out.push(rows[i++]);
      continue;
    }
    let end = i + 1;
    while (end < rows.length && (isBorder(rows[end].trim()) || isCells(rows[end].trim()))) end++;
    const block = rows.slice(i, end);
    out.push(...(readTable(block, habit, keepIndent) ?? block));
    i = end;
  }
  return out;
}
