/**
 * 出力の文章を Markdown として読み解く（プレビューに使う）。
 *
 * 出力は、Markdown の書き方と、ふつうの文章が混ざったもの。そこで、Markdown の決まりのうち、次のところは変えてある。
 * - 段落の中の改行は、そのまま改行として出す（Markdown では 1 つの行につながる）。改行を残したかどうかを、プレビューでも確かめられるように
 * - 行頭の空白は、そのまま出す（字下げを残した文章のため）
 * - HTML のタグは、表のセルの中の改行（<br>）のほかは、書かれたとおりの文字として出す
 * - 画像は読み込まず、書かれたとおりの文字として出す（プレビューから外部へ通信しないように）
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  /** href がないのは、開けない行き先（相対パスや、http・https・mailto でないもの）。見た目だけをリンクにする */
  | { type: 'link'; href?: string; children: Inline[] }
  | { type: 'break' };

export type Align = 'left' | 'center' | 'right' | null;

export interface ListItem {
  /** チェックボックスのある項目（- [ ] と - [x]）のとき、印が付いているかどうか */
  checked?: boolean;
  children: Block[];
}

export type Block =
  /** lines は、書かれたとおりの行（行頭の空白を含む） */
  | { type: 'paragraph'; lines: string[] }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'table'; head: string[]; align: Align[]; rows: string[][] }
  | { type: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { type: 'quote'; children: Block[] }
  | { type: 'rule' };

const LEAD = /^[ \t\u3000]*/;
const FENCE = /^([ \t\u3000]*)(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const ITEM = /^([ \t\u3000]*)([-*+]|\d{1,9}[.)])([ \t]+)(\S.*)$/;
const TASK = /^\[([ xX])\][ \t]+(.*)$/;
/** 4 桁以上の字下げ（半角の空白かタブ）。全角の空白の字下げは、文章の字下げなので数えない */
const INDENTED = /^(?: {4}|\t)/;

const isBlank = (line: string) => line.trim() === '';

/** 行頭の空白の幅（桁数）。全角の空白は 2 桁、タブは次の 4 桁の区切りまで。 */
function widthOf(lead: string): number {
  let n = 0;
  for (const ch of lead) n += ch === '\t' ? 4 - (n % 4) : ch === '\u3000' ? 2 : 1;
  return n;
}

const indentOf = (line: string) => widthOf(LEAD.exec(line)![0]);

/** 行頭の空白を、n 桁ぶんまで取り除く。 */
function dedent(line: string, n: number): string {
  let used = 0;
  let at = 0;
  while (at < line.length && used < n && /[ \t\u3000]/.test(line[at])) {
    used += widthOf(line[at]);
    at++;
  }
  return line.slice(at);
}

/** i 行目から、``` や ~~~ で囲んだコードが始まっていれば、それを読む。閉じていなければ、終わりまでをコードとする。 */
function fenceAt(lines: string[], i: number): { block: Block; next: number } | null {
  const open = FENCE.exec(lines[i]);
  if (!open) return null;
  const [, lead, marks, info] = open;
  // ``` で始まる行に ` が続くのは、行の中のコード（```x```）
  if (marks[0] === '`' && info.includes('`')) return null;
  const close = new RegExp(`^[ \\t\\u3000]*\\${marks[0]}{${marks.length},}[ \\t]*$`);
  const indent = widthOf(lead);
  const body: string[] = [];
  let j = i + 1;
  while (j < lines.length && !close.test(lines[j])) body.push(dedent(lines[j++], indent));
  const lang = info.trim().split(/\s+/)[0];
  return { block: { type: 'code', text: body.join('\n'), ...(lang && { lang }) }, next: Math.min(lines.length, j + 1) };
}

/** 表の 1 行を、セルに分ける。\| は、セルの中の縦線。 */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += s[i];
    }
  }
  // 終わりの縦線のあとには、セルはない
  if (cell.trim() !== '') cells.push(cell.trim());
  return cells;
}

const isRow = (line: string) => line.trimStart().startsWith('|');

/** i 行目から表が始まっていれば、それを読む。見出しの行の次に、区切りの行（| --- | --- |）があるものだけを表とする。 */
function tableAt(lines: string[], i: number): { block: Block; next: number } | null {
  if (!isRow(lines[i]) || i + 1 >= lines.length || !isRow(lines[i + 1])) return null;
  const head = splitRow(lines[i]);
  const marks = splitRow(lines[i + 1]);
  if (head.length === 0 || marks.length !== head.length || !marks.every((m) => /^:?-+:?$/.test(m))) return null;
  const align = marks.map((m): Align => {
    const left = m.startsWith(':');
    const right = m.endsWith(':');
    return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
  });
  const rows: string[][] = [];
  let j = i + 2;
  while (j < lines.length && isRow(lines[j])) {
    const cells = splitRow(lines[j++]).slice(0, head.length);
    while (cells.length < head.length) cells.push('');
    rows.push(cells);
  }
  return { block: { type: 'table', head, align, rows }, next: j };
}

const isOrdered = (mark: string) => /\d/.test(mark);

/** i 行目から始まる箇条書きを読む。字下げの深い項目は、入れ子の箇条書きとして、上の項目の中に入れる。 */
function listAt(lines: string[], start: number): { block: Block; next: number } {
  const first = ITEM.exec(lines[start])!;
  const ordered = isOrdered(first[2]);
  const base = widthOf(first[1]);
  const items: ListItem[] = [];
  // これより深く字下げされた印は、入れ子の項目
  const content = base + 2;
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      // 空行のあとは、同じ並びの項目か、入れ子の項目が続くときだけ、続きとみなす
      let j = i + 1;
      while (j < lines.length && isBlank(lines[j])) j++;
      const next = j < lines.length && !RULE.test(lines[j]) ? ITEM.exec(lines[j]) : null;
      if (!next) break;
      const indent = widthOf(next[1]);
      if (indent < base || (indent < content && isOrdered(next[2]) !== ordered)) break;
      i = j;
      continue;
    }
    const item = RULE.test(line) ? null : ITEM.exec(line);
    const indent = indentOf(line);
    if (item && indent >= base && (items.length === 0 || indent < content)) {
      // 印の種類（記号か番号か）が変わったら、別の箇条書き
      if (items.length > 0 && isOrdered(item[2]) !== ordered) break;
      const task = TASK.exec(item[4]);
      items.push({
        ...(task && { checked: task[1] !== ' ' }),
        children: [{ type: 'paragraph', lines: [task ? task[2] : item[4]] }],
      });
      i++;
      continue;
    }
    if (item && indent >= content) {
      const nested = listAt(lines, i);
      items[items.length - 1].children.push(nested.block);
      i = nested.next;
      continue;
    }
    // 印より浅い項目、字下げされていない行は、この箇条書きの外
    if (item || indent <= base) break;
    const children = items[items.length - 1].children;
    const fence = fenceAt(lines, i);
    if (fence) {
      children.push(fence.block);
      i = fence.next;
      continue;
    }
    // 字下げされた行は、項目の続き（改行は残す）
    const last = children[children.length - 1];
    if (last.type === 'paragraph') last.lines.push(line.trim());
    else children.push({ type: 'paragraph', lines: [line.trim()] });
    i++;
  }
  const number = ordered ? Number(first[2].slice(0, -1)) : 1;
  return { block: { type: 'list', ordered, ...(ordered && number !== 1 && { start: number }), items }, next: i };
}

/** 段落の途中でも、ここから別のまとまりが始まるか。番号の箇条書きは、1 から始まるときだけ（文中の「2024. 」などと区別する）。 */
function interrupts(lines: string[], i: number): boolean {
  const line = lines[i];
  if (FENCE.test(line) && fenceAt(lines, i)) return true;
  if (HEADING.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
  if (tableAt(lines, i)) return true;
  const item = ITEM.exec(line);
  return !!item && (!isOrdered(item[2]) || /^1[.)]$/.test(item[2]));
}

function blocksOf(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }
    const fence = fenceAt(lines, i);
    if (fence) {
      blocks.push(fence.block);
      i = fence.next;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) inner.push(QUOTE.exec(lines[i++])![1]);
      blocks.push({ type: 'quote', children: blocksOf(inner) });
      continue;
    }
    const table = tableAt(lines, i);
    if (table) {
      blocks.push(table.block);
      i = table.next;
      continue;
    }
    if (ITEM.test(line)) {
      const list = listAt(lines, i);
      blocks.push(list.block);
      i = list.next;
      continue;
    }
    if (INDENTED.test(line)) {
      // 4 桁以上字下げされた行の並びは、コード。あいだの空行も含める
      const body: string[] = [];
      let j = i;
      while (j < lines.length && (INDENTED.test(lines[j]) || isBlank(lines[j]))) body.push(lines[j++]);
      while (isBlank(body[body.length - 1])) body.pop();
      blocks.push({ type: 'code', text: body.map((l) => dedent(l, 4)).join('\n') });
      i += body.length;
      continue;
    }
    const paragraph = [line];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !interrupts(lines, i)) paragraph.push(lines[i++]);
    blocks.push({ type: 'paragraph', lines: paragraph });
  }
  return blocks;
}

/** 文章を、見出し・段落・表・箇条書き・コードなどのまとまりに分ける。 */
export function parseMarkdown(text: string): Block[] {
  return blocksOf(text.replace(/\r\n?/g, '\n').split('\n'));
}

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const WORD = /[\p{L}\p{N}]/u;
const OPENABLE = /^(?:https?:\/\/|mailto:)/i;

const runOf = (text: string, at: number) => {
  let n = 1;
  while (text[at + n] === text[at]) n++;
  return n;
};

/** from から先で、ちょうど size 個だけ並んだ ` の位置。 */
function findTicks(text: string, from: number, size: number): number {
  for (let j = from; j < text.length; j++) {
    if (text[j] !== '`') continue;
    const run = runOf(text, j);
    if (run === size) return j;
    j += run - 1;
  }
  return -1;
}

/** 強調の終わりの印の位置。行の中のコードと、\ で打ち消した字は飛ばす。 */
function findClose(text: string, from: number, mark: string, size: number): number {
  let j = from;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') {
      j += 2;
    } else if (ch === '`') {
      const run = runOf(text, j);
      const close = findTicks(text, j + run, run);
      j = close < 0 ? j + run : close + run;
    } else if (ch === mark) {
      const run = runOf(text, j);
      // 2 個の印は、2 個以上の並びの終わりで閉じる。1 個の印は、奇数個の並びの終わりで閉じる（偶数個は、中の太字の印）
      const fits = size === 2 ? run >= 2 : run % 2 === 1;
      const at = j + run - size;
      const after = text[at + size] ?? '';
      if (fits && at > from && !/\s/.test(text[at - 1]) && (mark !== '_' || !WORD.test(after))) return at;
      j += run;
    } else {
      j++;
    }
  }
  return -1;
}

/** at から始まる強調（**太字**、*斜体*、~~打ち消し~~）。 */
function emphasisAt(text: string, at: number): { node: Inline; end: number } | null {
  const mark = text[at];
  const run = runOf(text, at);
  if (mark === '~' && run < 2) return null;
  // _ は、語の途中では印にならない（snake_case など）
  if (mark === '_' && WORD.test(text[at - 1] ?? '')) return null;
  for (const size of mark === '~' ? [2] : run >= 2 ? [2, 1] : [1]) {
    const from = at + size;
    if (from >= text.length || /\s/.test(text[from])) continue;
    const close = findClose(text, from, mark, size);
    if (close < 0) continue;
    const type = mark === '~' ? 'del' : size === 2 ? 'strong' : 'em';
    return { node: { type, children: parseInline(text.slice(from, close)) }, end: close + size };
  }
  return null;
}

/** at の [ から始まるリンク（[文字](行き先)）。 */
function linkAt(text: string, at: number): { node: Inline; end: number } | null {
  let depth = 0;
  let close = -1;
  for (let j = at; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === '[') depth++;
    else if (text[j] === ']' && --depth === 0) {
      close = j;
      break;
    }
  }
  if (close < 0 || text[close + 1] !== '(') return null;
  let end = -1;
  depth = 0;
  for (let j = close + 1; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === '(') depth++;
    else if (text[j] === ')' && --depth === 0) {
      end = j;
      break;
    }
  }
  if (end < 0) return null;
  // 行き先のあとの "題" は使わない
  const target = /^<?([^\s<>]*)>?(?:\s+(?:"[^"]*"|'[^']*'))?$/.exec(text.slice(close + 2, end).trim());
  const label = text.slice(at + 1, close);
  if (!target || !label) return null;
  const href = OPENABLE.test(target[1]) ? target[1] : undefined;
  return { node: { type: 'link', ...(href && { href }), children: parseInline(label) }, end: end + 1 };
}

/** 1 行の中の書き方（`コード`、**太字**、*斜体*、~~打ち消し~~、リンク）を読み解く。 */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = '';
  const push = (node: Inline) => {
    if (plain) out.push({ type: 'text', text: plain });
    plain = '';
    out.push(node);
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const rest = () => text.slice(i);
    if (ch === '\\' && i + 1 < text.length && PUNCTUATION.test(text[i + 1])) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const run = runOf(text, i);
      const close = findTicks(text, i + run, run);
      if (close >= 0) {
        const code = text.slice(i + run, close);
        // ` を含むコードを囲むための、前後 1 つずつの空白は除く
        push({ type: 'code', text: /^ .* $/.test(code) && code.trim() ? code.slice(1, -1) : code });
        i = close + run;
      } else {
        plain += text.slice(i, i + run);
        i += run;
      }
      continue;
    }
    if (ch === '<') {
      const br = /^<br\s*\/?>/i.exec(rest());
      const auto = br ? null : /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(rest());
      if (br) push({ type: 'break' });
      if (auto) push({ type: 'link', href: auto[1], children: [{ type: 'text', text: auto[1] }] });
      const matched = br ?? auto;
      if (matched) {
        i += matched[0].length;
        continue;
      }
    }
    // ![…](…) は画像。読み込まずに、書かれたとおりに出す
    const found =
      ch === '[' && text[i - 1] !== '!'
        ? linkAt(text, i)
        : ch === '*' || ch === '_' || ch === '~'
          ? emphasisAt(text, i)
          : null;
    if (found) {
      push(found.node);
      i = found.end;
      continue;
    }
    // 印にならなかった記号の並びは、まとめて文字として出す
    const run = ch === '*' || ch === '_' || ch === '~' ? runOf(text, i) : 1;
    plain += text.slice(i, i + run);
    i += run;
  }
  if (plain) out.push({ type: 'text', text: plain });
  return out;
}
