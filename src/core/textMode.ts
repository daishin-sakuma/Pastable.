/**
 * 貼り付けたテキスト（座標なし）を「行」に変換する。
 * 文字数から行の長さを見積もり、空行を行間の空きとして扱う。
 */
import { isCJK, median, textWidthEm } from './chars';
import { isPageNumber } from './headerFooter';
import { restoreTables } from './table';
import { codeRows, columns, fencedRows, preformattedRows, readTerminal } from './terminal';
import type { Line, Options } from './types';

const stripEnd = (s: string) => s.replace(/[\s\u3000]+$/, '');
const signature = (s: string) => s.trim().replace(/[0-9０-９]+/g, '#').replace(/\s+/g, ' ');

function pageNumberOf(text: string): number | null {
  const m = /[0-9０-９]+/.exec(text);
  if (!m) return null;
  return parseInt(
    m[0].replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)),
    10,
  );
}

/** ページ番号だけの行を見つける。 */
function findPageNumbers(rows: string[], widths: number[], full: number): Set<number> {
  const marked = new Set<number>();
  const candidates = rows.map((r, i) => (isPageNumber(r) ? i : -1)).filter((i) => i >= 0);
  const candidate = new Set(candidates);
  /** a 行目と b 行目のあいだに、本文の行があるか */
  const bodyBetween = (a: number, b: number) => {
    for (let i = a + 1; i < b; i++) if (rows[i].trim() !== '' && !candidate.has(i)) return true;
    return false;
  };

  // 1 ずつ増えていく番号の並びは、まとめてページ番号とみなす。
  // ページ番号のあいだには、そのページの本文がある。番号だけが続けて並んでいるところは、本文に書かれた数字
  let run: number[] = [];
  const flush = () => {
    if (run.length >= 2) run.forEach((i) => marked.add(i));
    run = [];
  };
  for (const i of candidates) {
    const n = pageNumberOf(rows[i]);
    if (n === null) continue;
    const last = run[run.length - 1];
    if (last !== undefined && (n !== pageNumberOf(rows[last])! + 1 || !bodyBetween(last, i))) flush();
    run.push(i);
  }
  flush();

  const nonBlank = rows.map((r, i) => (r.trim() !== '' ? i : -1)).filter((i) => i >= 0);
  for (const i of candidates) {
    if (marked.has(i)) continue;
    const pos = nonBlank.indexOf(i);
    const prev = pos > 0 ? nonBlank[pos - 1] : -1;
    const next = pos + 1 < nonBlank.length ? nonBlank[pos + 1] : -1;
    // 「- 3 -」「Page 3」「3 / 10」のように飾りのついた番号は、それだけでページ番号とみなす
    const t = rows[i].trim();
    if (/[0-9０-９]/.test(t) && !/^[0-9０-９]+$/.test(t) && nonBlank.length > 1) marked.add(i);
    // 数字だけの行は、右端まで届いた行と次の行のあいだに挟まっている（文の途中でページが変わった）ときに限る。
    // 前後も数字だけの行なら、数字を並べて書いたところ
    else if (prev >= 0 && next >= 0 && !candidate.has(prev) && !candidate.has(next) && widths[prev] >= full - 3)
      marked.add(i);
  }
  return marked;
}

/**
 * 折り返しの位置に入ったスペースを取り除く。
 * 1 行にまとまって貼り付けられた和文の段落で、ほぼ一定の間隔でスペースが現れる場合、
 * それは紙面の行末が変換されたものとみなす。
 */
function removeWrapSpaces(rows: string[]): { rows: string[]; wrap: number | null } {
  const spacesOf = (row: string) => {
    const chars = Array.from(row);
    /** 半角スペースの位置。cjk は、和文と和文に挟まれているもの（取り除く候補） */
    const spaces: { index: number; at: number; cjk: boolean }[] = [];
    let at = 0;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] === ' ') spaces.push({ index: i, at, cjk: isCJK(chars[i - 1]) && isCJK(chars[i + 1]) });
      at += textWidthEm(chars[i]);
    }
    return { chars, spaces, positions: spaces.filter((s) => s.cjk) };
  };
  const parsed = rows.map(spacesOf);

  // 2 つ以上のスペースがほぼ等間隔に並ぶ行から、紙面の 1 行の長さを求める。
  // 行末や行頭が英数字のところは、和文に挟まれたスペースにならない。そこでは間隔が 2 行ぶん、3 行ぶんになる
  const lengths: number[] = [];
  for (const { positions } of parsed) {
    if (positions.length < 2) continue;
    const segs = positions.map((p, i) => p.at - (i ? positions[i - 1].at : 0));
    const shortest = Math.min(...segs);
    const single = segs.filter((s) => s <= 1.25 * shortest);
    const max = Math.max(...single);
    const linesOf = (s: number) => [1, 2, 3, 4].find((k) => s >= 0.8 * k * max && s <= 1.02 * k * max);
    if (max >= 12 && single.length >= 2 && segs.every(linesOf)) lengths.push(...single);
  }
  if (lengths.length < 2) return { rows, wrap: null };
  const wrap = median(lengths);
  const inReach = (seg: number) => seg >= 0.8 * wrap && seg <= 1.08 * wrap;

  const fixed = parsed.map(({ chars, spaces, positions }, r) => {
    if (positions.length === 0) return rows[r];
    const drop = new Set<number>();
    let last = 0;
    for (let i = 0; i < spaces.length; i++) {
      const space = spaces[i];
      if (!inReach(space.at - last)) continue;
      if (space.cjk) {
        drop.add(space.index);
        last = space.at;
        continue;
      }
      // 英数字に接するスペース：折り返しでできたものか、もとからあったものかは見分けられないので、残す。
      // ただし、折り返しがありそうな範囲に、和文に挟まれたスペースが 1 つもなければ、ここで折り返したとみなして、
      // 次の行をここから数える（数え直さないと、その先の折り返しをすべて見落とす）
      const candidates = spaces.slice(i).filter((s) => inReach(s.at - last));
      if (candidates.some((s) => s.cjk)) continue;
      const from = last;
      last = candidates.reduce((a, b) => (Math.abs(b.at - from - wrap) < Math.abs(a.at - from - wrap) ? b : a)).at;
    }
    return chars.filter((_, i) => !drop.has(i)).join('');
  });
  return { rows: fixed, wrap };
}

/** ``` で囲んだコードの外の行にだけ、change を当てる（囲みの中は、1 字も変えない）。 */
function outsideFences(rows: string[], change: (rows: string[]) => string[]): string[] {
  const fenced = fencedRows(rows);
  if (fenced.size === 0) return change(rows);
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && fenced.has(i) === fenced.has(start)) continue;
    const part = rows.slice(start, i);
    for (const row of fenced.has(start) ? part : change(part)) out.push(row);
    start = i;
  }
  return out;
}

export function linesFromText(raw: string, options: Options): { lines: Line[]; removed: number } {
  const terminal = readTerminal(raw.replace(/\r\n?/g, '\n').split('\n'));
  const mono = terminal.mono;
  // ``` で囲んだコードは、はじめに取り分けて、表の書き直しにも、空白の手入れにもかけない
  // 端末からのコピーと分かっていれば、共通の字下げは取り除いてある。残っている字下げは、箇条書きの中の表のもの
  let rows = options.markdownTables ? outsideFences(terminal.rows, (part) => restoreTables(part, mono)) : terminal.rows;
  let wrap: number | null = null;
  if (options.cjkSpaces === 'smart' && !mono) {
    const fenced = fencedRows(rows);
    const fixed = removeWrapSpaces(rows.map((row, i) => (fenced.has(i) ? '' : row)));
    rows = fixed.rows.map((row, i) => (fenced.has(i) ? rows[i] : row));
    wrap = fixed.wrap;
  }

  // 改ページ文字は、その位置でページを区切る
  const breakBefore = new Set<number>();
  const split: string[] = [];
  for (const row of rows) {
    const parts = row.split('\f');
    parts.forEach((part, k) => {
      if (k > 0) breakBefore.add(split.length);
      split.push(part);
    });
  }
  rows = split;

  const pre = preformattedRows(rows);
  /** ``` で囲んだコードの行（中の空行も含む） */
  const fenced = fencedRows(rows);
  /** 囲まれていないコードの行。端末からコピーした行は、行の終わり方と字下げから、あとでコードを見分ける */
  const loose = new Set<number>();
  if (!mono) {
    for (const i of codeRows(rows)) {
      // 表の行は、表として残す
      if (pre.has(i)) continue;
      loose.add(i);
      pre.add(i);
    }
  }
  /** a 行目と b 行目のあいだの空行が、コードの中のものか（その数のまま残す） */
  const insideCode = (a: number, b: number) => {
    if (!fenced.has(a) || !fenced.has(b)) return loose.has(a) && loose.has(b);
    for (let i = a + 1; i < b; i++) if (!fenced.has(i)) return false;
    return true;
  };
  // 端末からコピーした行は、桁数で長さを測る（全角 1 字 = 1）
  const widths = rows.map((r) => (mono ? columns(stripEnd(r)) / 2 : textWidthEm(stripEnd(r))));
  const sorted = widths.filter((w) => w > 0).sort((a, b) => b - a);
  // 本文の行の長さ（上位 1 割あたり）
  const full = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : 0;
  // 紙面の 1 行よりずっと長い行は、すでに 1 段落が 1 行にまとまっている
  const soloOver = wrap ? Math.min(60, 1.5 * wrap) : 60;
  // 端末の画面にページ番号はない。数字だけの行も、文章の一部として残す
  const pageNumbers = options.stripHeaderFooter && !mono ? findPageNumbers(rows, widths, full) : new Set<number>();
  for (const i of pre) pageNumbers.delete(i);

  interface Entry {
    row: number;
    text: string;
    y: number;
    page: number;
  }
  const entries: Entry[] = [];
  let page = 0;
  let y = 0;
  rows.forEach((text, i) => {
    if (breakBefore.has(i) || pageNumbers.has(i)) {
      page++;
      y = 0;
    }
    if (pageNumbers.has(i)) return;
    y += 1;
    if (text.trim() === '') return;
    entries.push({ row: i, text, y, page });
  });

  // 各ページの先頭でくり返される行（柱・ヘッダー）を取り除く
  const dropped = new Set<Entry>();
  if (options.stripHeaderFooter && page >= 1) {
    const firsts = new Map<number, Entry>();
    for (const e of entries) if (!firsts.has(e.page)) firsts.set(e.page, e);
    const bySig = new Map<string, Entry[]>();
    for (const e of firsts.values()) {
      const key = signature(e.text);
      bySig.set(key, [...(bySig.get(key) ?? []), e]);
    }
    /** そのページの、ほかの行の数 */
    const others = new Map<number, number>();
    for (const e of entries) others.set(e.page, (others.get(e.page) ?? 0) + (firsts.get(e.page) === e ? 0 : 1));
    for (const list of bySig.values()) {
      if (list.length < Math.max(2, Math.ceil(firsts.size * 0.5))) continue;
      // 座標がないので、くり返しているというだけでは、柱かどうかは決められない。あとに続く本文の量も見る。
      // 1 字も違わない行は、あとに本文が続いていれば柱とみなす。数字だけが違う行（「第 1 章」「第 2 章」のような
      // 見出しかもしれない）は、どのページにも本文が 3 行以上続いているときに限る
      const same = list.every((e) => e.text.trim() === list[0].text.trim());
      const body = median(list.map((e) => others.get(e.page) ?? 0));
      if (body < (same ? 1 : 3)) continue;
      // その行しかないページでは、取り除かない（ページが空になる）
      for (const e of list) if ((others.get(e.page) ?? 0) > 0) dropped.add(e);
    }
  }
  // 取り除くと何も残らないときは、取り除かない（番号やくり返しの行しかない文章は、それが本文）
  if (options.stripHeaderFooter && entries.length === dropped.size && rows.some((row) => row.trim() !== '')) {
    return linesFromText(raw, { ...options, stripHeaderFooter: false });
  }

  const lines: Line[] = entries
    .filter((e) => !dropped.has(e))
    .map((e, k, kept) => {
      const line: Line = { text: e.text, x0: 0, x1: widths[e.row], y: e.y, size: 1, page: e.page, col: 0 };
      if (pre.has(e.row)) {
        // タブで区切った表では、行末のタブも区切り（空のセル）なので、残す
        const table = e.text.includes('\t') && !fenced.has(e.row) && !loose.has(e.row);
        const text = table ? e.text.replace(/ +$/, '') : stripEnd(e.text);
        const above = kept[k - 1];
        const gap = above && above.page === e.page && insideCode(above.row, e.row) ? e.row - above.row - 1 : 0;
        return { ...line, text, pre: true, mono, ...(gap > 0 ? { gap } : {}) };
      }
      if (!mono) return { ...line, solo: widths[e.row] > soloOver };
      // 行頭の空白は、字下げの量として位置に反映する（1 桁 = 0.5）
      const lead = /^ */.exec(e.text)![0].length;
      return { ...line, text: e.text.slice(lead), x0: lead / 2, mono };
    });
  return { lines, removed: pageNumbers.size + dropped.size };
}
