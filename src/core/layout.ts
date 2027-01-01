/**
 * 位置つきの文字列片から、読む順に並んだ「行」を組み立てる。
 * 段組（2 段・3 段）は、複数行にわたって続く縦の空白帯を探して分ける。
 */
import { firstChar, isCJK, lastChar, median } from './chars';
import type { Line, PageInput, Run } from './types';

interface Row {
  y: number;
  size: number;
  runs: Run[];
}

interface Seg {
  x0: number;
  x1: number;
  row: number;
  runs: Run[];
}

type Interval = [number, number];

const isBlank = (s: string) => s.trim() === '';

/** ベースラインの近い文字列片を 1 つの行にまとめる。上付き・下付きも同じ行に入る。 */
function clusterRows(runs: Run[]): Row[] {
  const sorted = [...runs].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Row[] = [];
  let cur: (Row & { hasText: boolean }) | null = null;
  for (const r of sorted) {
    const blank = isBlank(r.str);
    if (cur && Math.abs(r.y - cur.y) <= 0.45 * Math.max(cur.size, r.size)) {
      cur.runs.push(r);
      if (!blank && (!cur.hasText || r.size > cur.size * 1.05)) {
        cur.y = r.y;
        cur.size = r.size;
        cur.hasText = true;
      }
    } else {
      cur = { y: r.y, size: r.size, runs: [r], hasText: !blank };
      rows.push(cur);
    }
  }

  const out: Row[] = [];
  for (const row of rows) {
    const text = row.runs.filter((r) => !isBlank(r.str));
    if (text.length === 0) continue;
    // 文字数のいちばん多いサイズを、その行のサイズとする
    const bySize = new Map<number, { chars: number; ys: number[]; size: number }>();
    for (const r of text) {
      const key = Math.round(r.size * 4);
      const e = bySize.get(key) ?? { chars: 0, ys: [], size: r.size };
      e.chars += r.str.trim().length;
      e.ys.push(r.y);
      bySize.set(key, e);
    }
    let best = { chars: -1, ys: [0], size: row.size };
    for (const e of bySize.values()) if (e.chars > best.chars) best = e;
    const sortedRuns = [...row.runs].sort((a, b) => a.x - b.x);
    // 太字を二度描きで表現した重複を捨てる
    const deduped: Run[] = [];
    for (const r of sortedRuns) {
      const prev = deduped[deduped.length - 1];
      if (
        prev &&
        !isBlank(r.str) &&
        prev.str === r.str &&
        Math.abs(prev.x - r.x) < 0.2 * r.size &&
        Math.abs(prev.y - r.y) < 0.2 * r.size
      ) {
        continue;
      }
      deduped.push(r);
    }
    out.push({ y: median(best.ys), size: best.size, runs: deduped });
  }
  return out;
}

/** 行を、1em を超える空きで区切る。区切ったものが段組検出の単位になる。 */
function buildSegments(rows: Row[]): Seg[] {
  const segs: Seg[] = [];
  rows.forEach((row, rowIndex) => {
    let cur: Seg | null = null;
    for (const r of row.runs) {
      if (isBlank(r.str)) {
        if (cur) cur.runs.push(r);
        continue;
      }
      if (cur && r.x - cur.x1 <= 1.0 * row.size) {
        cur.runs.push(r);
        cur.x1 = Math.max(cur.x1, r.x + r.w);
      } else {
        cur = { x0: r.x, x1: r.x + r.w, row: rowIndex, runs: [r] };
        segs.push(cur);
      }
    }
  });
  return segs;
}

function gapsOf(rowSegs: Seg[], lo: number, hi: number): Interval[] {
  const sorted = [...rowSegs].sort((a, b) => a.x0 - b.x0);
  const gaps: Interval[] = [];
  let cursor = lo;
  for (const s of sorted) {
    if (s.x0 > cursor) gaps.push([cursor, s.x0]);
    cursor = Math.max(cursor, s.x1);
  }
  if (hi > cursor) gaps.push([cursor, hi]);
  return gaps;
}

function intersect(a: Interval[], b: Interval[], minWidth: number): Interval[] {
  const out: Interval[] = [];
  for (const [a0, a1] of a) {
    for (const [b0, b1] of b) {
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      if (hi - lo >= minWidth) out.push([lo, hi]);
    }
  }
  return out;
}

/** その側が「文章の段」らしいか。表のセルのような短い断片の集まりは段とみなさない。 */
function looksLikeColumn(segs: Seg[], em: number): boolean {
  if (segs.length < 4) return false;
  const x0 = Math.min(...segs.map((s) => s.x0));
  const x1 = Math.max(...segs.map((s) => s.x1));
  const extent = x1 - x0;
  if (extent < 8 * em) return false;
  return median(segs.map((s) => s.x1 - s.x0)) >= 0.6 * extent;
}

/** 段組を読む順のグループに分ける。分けられなければ全体を 1 グループで返す。 */
function splitColumns(segs: Seg[], em: number, depth = 0): Seg[][] {
  if (segs.length < 8 || depth > 3) return [segs];
  const rowIds = [...new Set(segs.map((s) => s.row))].sort((a, b) => a - b);
  if (rowIds.length < 4) return [segs];
  const byRow = new Map<number, Seg[]>();
  for (const s of segs) {
    const list = byRow.get(s.row);
    if (list) list.push(s);
    else byRow.set(s.row, [s]);
  }
  const lo = Math.min(...segs.map((s) => s.x0));
  const hi = Math.max(...segs.map((s) => s.x1));
  const minGutter = 1.2 * em;
  const rowGaps = rowIds.map((id) => gapsOf(byRow.get(id)!, lo, hi).filter(([a, b]) => b - a >= minGutter));

  let best: { i: number; j: number; gutter: Interval; score: number } | null = null;
  for (let i = 0; i + 3 < rowIds.length; i++) {
    let cur = rowGaps[i];
    if (cur.length === 0) continue;
    let j = i;
    for (let k = i + 1; k < rowIds.length; k++) {
      const next = intersect(cur, rowGaps[k], minGutter);
      if (next.length === 0) break;
      cur = next;
      j = k;
    }
    if (j - i + 1 < 4) continue;
    const band = new Set(rowIds.slice(i, j + 1));
    const bandSegs = segs.filter((s) => band.has(s.row));
    for (const gutter of cur) {
      const left = bandSegs.filter((s) => s.x1 <= gutter[0] + 0.01);
      const right = bandSegs.filter((s) => s.x0 >= gutter[1] - 0.01);
      if (!looksLikeColumn(left, em) || !looksLikeColumn(right, em)) continue;
      const score = Math.min(left.length, right.length);
      if (!best || score > best.score) best = { i, j, gutter, score };
    }
  }
  if (!best) return [segs];

  const { i, j, gutter } = best;
  const before = new Set(rowIds.slice(0, i));
  const band = new Set(rowIds.slice(i, j + 1));
  const after = new Set(rowIds.slice(j + 1));
  const pick = (rows: Set<number>) => segs.filter((s) => rows.has(s.row));
  const bandSegs = pick(band);
  const left = bandSegs.filter((s) => s.x1 <= gutter[0] + 0.01);
  const right = bandSegs.filter((s) => s.x0 >= gutter[1] - 0.01);
  const beforeSegs = pick(before);
  const afterSegs = pick(after);
  return [
    ...(beforeSegs.length ? splitColumns(beforeSegs, em, depth + 1) : []),
    ...splitColumns(left, em, depth + 1),
    ...splitColumns(right, em, depth + 1),
    ...(afterSegs.length ? splitColumns(afterSegs, em, depth + 1) : []),
  ];
}

/**
 * 隣り合う文字列片のあいだに何を入れるか。gap は em 単位。
 * 文字認識の結果は、枠が文字の見えている部分だけを囲む（句読点のあとは広く空いて見える）うえに
 * 文字サイズも粗い見積もりなので、空きの判定をゆるくする。
 */
function separator(a: string | undefined, b: string | undefined, gap: number, hadSpace: boolean, ocr: boolean): string {
  if (gap >= (ocr ? 4 : 3)) return '\t';
  const ca = isCJK(a);
  const cb = isCJK(b);
  if (ca && cb) {
    if (gap >= (ocr ? 1.6 : 0.7)) return '\u3000';
    return hadSpace && gap >= 0.2 ? ' ' : '';
  }
  if (ca || cb) {
    return (hadSpace && gap >= 0.15) || gap >= (ocr ? 0.9 : 0.45) ? ' ' : '';
  }
  return hadSpace || gap >= 0.18 ? ' ' : '';
}

function lineFromRow(row: Row, page: number, col: number, ocr: boolean): Line | null {
  let text = '';
  let prev: Run | null = null;
  let sawBlank = false;
  let x0 = 0;
  let x1 = 0;
  for (const r of row.runs) {
    if (isBlank(r.str)) {
      if (prev) sawBlank = true;
      else if (r.str.includes('\u3000') && text === '') {
        // 行頭の全角スペースは字下げとして残す
        text = r.str;
        x0 = r.x;
        x1 = r.x;
        prev = null;
      }
      continue;
    }
    if (!prev) {
      if (text === '') x0 = r.x;
      text += r.str;
    } else {
      const gap = (r.x - (prev.x + prev.w)) / row.size;
      const hadSpace = sawBlank || /\s$/.test(text) || /^\s/.test(r.str);
      const head = text.replace(/\s+$/, '');
      const tail = r.str.replace(/^\s+/, '');
      text = head + separator(lastChar(head), firstChar(tail), gap, hadSpace, ocr) + tail;
    }
    x1 = Math.max(x1, r.x + r.w);
    prev = r;
    sawBlank = false;
  }
  if (!prev) return null;
  const line: Line = { text, x0, x1, y: row.y, size: row.size, page, col };
  if (ocr) line.ocr = true;
  return line;
}

/** 1 ページ分の文字列片を、読む順に並んだ行にする。 */
export function layoutPage(input: PageInput, page: number): Line[] {
  const all = input.runs.filter((r) => r.str !== '' && r.size > 0 && Number.isFinite(r.x) && Number.isFinite(r.y));
  const ocr = input.ocr === true;
  // そのまま残す行（表の行）は、ほかの文字列片とまとめずに、あとで読む順のところに差し込む
  const fixed = all.filter((r) => r.pre).sort((a, b) => a.y - b.y);
  const asLine = (r: Run, col: number): Line => ({
    text: r.str,
    x0: r.x,
    x1: r.x + r.w,
    y: r.y,
    size: r.size,
    page,
    col,
    pre: true,
    ...(r.cells && { cells: r.cells }),
    ...(r.head && { head: true }),
    ...(ocr && { ocr }),
  });
  const runs = all.filter((r) => !r.pre);
  if (runs.length === 0) return fixed.map((r) => asLine(r, 0));
  const rows = clusterRows(runs);
  if (rows.length === 0) return fixed.map((r) => asLine(r, 0));
  const em = median(rows.map((r) => r.size));
  const groups = splitColumns(buildSegments(rows), em);

  const lines: Line[] = [];
  groups.forEach((group, col) => {
    const groupRows = clusterRows(group.flatMap((s) => s.runs));
    for (const row of groupRows) {
      const line = lineFromRow(row, page, col, ocr);
      if (line) lines.push(line);
    }
  });
  for (const r of fixed) {
    // 横に重なりのいちばん大きい段に入れる（段組のない紙面では、段は 1 つ）
    const overlap = (group: Seg[]) =>
      Math.min(r.x + r.w, Math.max(...group.map((s) => s.x1))) - Math.max(r.x, Math.min(...group.map((s) => s.x0)));
    let col = 0;
    groups.forEach((group, i) => {
      if (overlap(group) > overlap(groups[col])) col = i;
    });
    // その段の、この行より下にある最初の行の前。なければ、その段の最後
    let at = lines.findIndex((l) => l.col === col && l.y > r.y);
    if (at < 0) {
      at = lines.findIndex((l) => l.col > col);
      if (at < 0) at = lines.length;
    }
    lines.splice(at, 0, asLine(r, col));
  }
  return lines;
}
