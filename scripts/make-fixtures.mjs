// 検証用の PDF を作る。元の段落構造が分かっている文章を自前で組版して PDF にし、
// 期待される出力（.expected.txt）を並べて書き出す。
//   node scripts/make-fixtures.mjs
// 和文フォントは macOS のヒラギノを使う。生成した PDF はリポジトリに含めるので、ふだんは実行不要。
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'tests', 'fixtures');
mkdirSync(outDir, { recursive: true });

const MINCHO = ['/System/Library/Fonts/ヒラギノ明朝 ProN.ttc', 'HiraMinProN-W3'];
const GOTHIC = ['/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc', 'HiraginoSans-W3'];
const TIMES = ['Times-Roman'];
const HELVETICA = ['Helvetica'];

const A4 = { w: 595.28, h: 841.89 };
const mm = (v) => (v * 72) / 25.4;

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const JA = [
  '文書を紙面に収めるとき、行は版面の幅に合わせて折り返される。',
  'この折り返しは読み手のためのものであり、書き手が意図した改行ではない。',
  'ところが、PDFから文章をコピーすると、折り返しの位置に改行や空白が残ってしまうことが多い。',
  '貼り付けた先で一行ずつ手で直すのは、思いのほか時間のかかる作業である。',
  '段落の切れ目は、行が右端に届かずに終わっているかどうかで見分けられる。',
  '行間が他より広く空いていれば、そこには意図的な空行があったと考えてよい。',
  '日本語の文章では、段落の最初を一字下げる習慣が広く使われている。',
  '字下げは書き手の意図であるから、コピーした後にも残っているべきだ。',
  '一方で、ページの下端に置かれたページ番号は、本文の一部ではない。',
  'ページをまたいで続く文は、何事もなかったかのように一続きにつながってほしい。',
  '2026年の時点でも、この問題は多くの人を悩ませている。',
  'たとえばA4判の報告書では、1行におよそ40文字、1ページに40行ほどが入る。',
  '英単語やURLのような長い語が行末にかかると、行の長さは少しずつ不揃いになる。',
  '禁則処理によって、句読点や閉じ括弧が行頭に来ないよう調整されることもある。',
  'そのため、行が少し短いというだけでは、段落の終わりとは言い切れない。',
  '判断には、次の行の先頭に来る語がその余白に収まったはずかどうかを使う。',
  '収まったはずなのに改行されているなら、それは意図した改行である。',
  '逆に、収まらないから折り返されたのであれば、文章は続いている。',
  'この考え方は、和文でも欧文でも同じように当てはまる。',
  '見出しは本文と文字の大きさが違うので、別の行として扱えばよい。',
  '箇条書きは、行頭の記号や番号を手がかりにして一項目ずつ分ける。',
  '二段組の紙面では、まず左の段を上から下へ読み、続いて右の段へ移る。',
  '段をまたぐ箇所でも、文が続いているなら切れ目なくつなぐ必要がある。',
  '「引用符で囲まれた文」が行をまたぐときも、扱いは変わらない。',
  '数値は1,234.5のように桁区切りや小数点を含むことがあるが、途中で切ってはならない。',
  '道具は目立たないほうがよく、使う人が結果だけを受け取れるのが理想である。',
];

const EN = [
  'When a document is laid out on a page, each line is broken to fit the width of the text block.',
  'These breaks exist for the reader and carry no meaning of their own.',
  'Copying text out of a PDF, however, often preserves every one of them.',
  'The result is a paragraph chopped into short pieces that must be repaired by hand.',
  'A paragraph normally ends with a line that stops short of the right margin.',
  'Extra vertical space between two lines is a strong sign of an intentional break.',
  'Long words are frequently hyphenated at the end of a line, and the two halves should be joined again.',
  'Compound terms such as state-of-the-art keep their hyphens no matter where the line happens to break.',
  'Page numbers and running headers are not part of the text and should disappear.',
  'A sentence that continues across a page boundary should read as if the boundary were never there.',
  'In 2026 this is still a surprisingly common source of frustration.',
  'The decision rule is simple: would the first word of the next line have fitted in the remaining space?',
  'If it would have fitted, the author chose to break the line there.',
  'If it would not, the break is an artifact of the layout and can be removed safely.',
  'Headings differ from body text in size, so they are kept on lines of their own.',
  'List items are recognised by the marker at the start of the line.',
  'In a two-column layout the left column is read from top to bottom before the right one.',
  'Numbers such as 1,234.5 contain punctuation but must never be split apart.',
  'Good tools stay out of the way and simply hand back the result.',
  'Internationalization, characterization and misunderstanding are long enough to be hyphenated occasionally.',
];

function paragraphs(pool, count, seed, min, max, sep) {
  const rand = rng(seed);
  const out = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const n = min + Math.floor(rand() * (max - min + 1));
    const sentences = [];
    for (let k = 0; k < n; k++) sentences.push(pool[(cursor++ * 7 + Math.floor(rand() * 3)) % pool.length]);
    out.push(sentences.join(sep));
  }
  return out;
}

// ---- 組版 ----------------------------------------------------------------

const isCJK = (ch) => /[\u3001-\u30ff\u3400-\u9fff\uff01-\uff9f]/.test(ch);
const NO_START = /[、。，．）」』】！？ー々ゃゅょっャュョッ]/;
const NO_END = /[（「『【]/;

function tokenize(text) {
  const tokens = [];
  let word = '';
  const flush = () => {
    if (word) tokens.push({ t: 'word', s: word });
    word = '';
  };
  for (const ch of text) {
    if (ch === ' ') {
      flush();
      tokens.push({ t: 'space', s: ' ' });
    } else if (isCJK(ch) || ch === '\u3000') {
      flush();
      tokens.push({ t: 'cjk', s: ch });
    } else word += ch;
  }
  flush();
  return tokens;
}

class Composer {
  /** frames(pageIndex) はそのページの版面（段）の配列を返す。 */
  constructor(path, frames, decorate) {
    this.doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
    this.stream = createWriteStream(path);
    this.doc.pipe(this.stream);
    this.frames = frames;
    this.decorate = decorate;
    this.pageIndex = -1;
    this.newPage();
  }
  newPage() {
    this.doc.addPage();
    this.pageIndex++;
    this.decorate?.(this, this.pageIndex);
    this.pageFrames = this.frames(this.pageIndex);
    this.frameIndex = 0;
    this.y = this.pageFrames[0].y;
  }
  get frame() {
    return this.pageFrames[this.frameIndex];
  }
  font(f, size) {
    this.doc.font(...f).fontSize(size);
  }
  width(s) {
    return this.doc.widthOfString(s);
  }
  /** 高さ h の行を置ける位置へ進み、その行の y を返す。 */
  place(h) {
    if (this.y + h > this.frame.y + this.frame.h + 0.01) {
      if (this.frameIndex + 1 < this.pageFrames.length) {
        this.frameIndex++;
        this.y = this.frame.y;
      } else this.newPage();
    }
    const y = this.y;
    this.y += h;
    return y;
  }
  space(h) {
    // 版面の先頭では空きを入れない
    if (this.y > this.frame.y + 0.01) this.y += h;
  }
  draw(s, x, y) {
    this.doc.text(s, x, y, { lineBreak: false });
  }

  breakLines(text, width, indent, rest, hyphenate) {
    const tokens = tokenize(text);
    const lines = [];
    let cur = [];
    let curW = 0;
    let avail = width - indent;
    const pushLine = (last) => {
      while (cur.length && cur[cur.length - 1].t === 'space') curW -= cur.pop().w;
      lines.push({ tokens: cur, w: curW, indent: lines.length === 0 ? indent : rest, last });
      cur = [];
      curW = 0;
      avail = width - rest;
    };
    for (let i = 0; i < tokens.length; i++) {
      const tk = { ...tokens[i], w: this.width(tokens[i].s) };
      if (tk.t === 'space' && cur.length === 0) continue;
      if (curW + tk.w <= avail + 0.01 || cur.length === 0) {
        cur.push(tk);
        curW += tk.w;
        continue;
      }
      if (tk.t === 'space') {
        pushLine(false);
        continue;
      }
      if (tk.t === 'word' && hyphenate && /^[A-Za-z]{9,}$/.test(tk.s)) {
        let k = tk.s.length - 3;
        while (k >= 3 && curW + this.width(tk.s.slice(0, k) + '-') > avail) k--;
        if (k >= 3) {
          const head = tk.s.slice(0, k) + '-';
          cur.push({ t: 'word', s: head, w: this.width(head) });
          curW += this.width(head);
          pushLine(false);
          const tail = tk.s.slice(k);
          cur.push({ t: 'word', s: tail, w: this.width(tail) });
          curW = this.width(tail);
          continue;
        }
      }
      // 禁則：行頭に来られない文字は、前の文字を道連れにして次の行へ送る（追い出し）
      const carry = [];
      if (tk.t === 'cjk' && NO_START.test(tk.s) && cur.length > 1) carry.unshift(cur.pop());
      while (cur.length > 1 && NO_END.test(cur[cur.length - 1].s)) carry.unshift(cur.pop());
      curW = cur.reduce((sum, t) => sum + t.w, 0);
      pushLine(false);
      for (const c of [...carry, tk]) {
        cur.push(c);
        curW += c.w;
      }
    }
    if (cur.length) pushLine(true);
    else if (lines.length) lines[lines.length - 1].last = true;
    return lines;
  }

  /**
   * 段落を組む。style: { font, size, lh, indent, rest, justify: 'glyph'|'space'|false, align, hyphenate, width, dx }
   */
  paragraph(text, style) {
    this.font(style.font, style.size);
    const lead = style.size * style.lh;
    const frameW = () => this.frame.w - (style.dx ?? 0) - (style.dr ?? 0);
    const lines = this.breakLines(text, frameW(), style.indent ?? 0, style.rest ?? 0, style.hyphenate);
    for (const line of lines) {
      const y = this.place(lead);
      this.font(style.font, style.size);
      const top = y + (lead - style.size) / 2;
      const left = this.frame.x + (style.dx ?? 0);
      const avail = frameW() - line.indent;
      let x = left + line.indent;
      if (style.align === 'right') x = left + frameW() - line.w;
      if (style.align === 'center') x = left + (frameW() - line.w) / 2;
      const justify = !line.last && style.justify;
      if (!justify) {
        this.draw(line.tokens.map((t) => t.s).join(''), x, top);
        continue;
      }
      const extra = avail - line.w;
      const slots =
        justify === 'glyph' ? line.tokens.length - 1 : line.tokens.filter((t) => t.t === 'space').length;
      const add = slots > 0 ? extra / slots : 0;
      for (const t of line.tokens) {
        if (t.t !== 'space') this.draw(t.s, x, top);
        x += t.w;
        if (justify === 'glyph' || t.t === 'space') x += add;
      }
    }
  }
  end() {
    this.doc.end();
    return new Promise((resolve) => this.stream.on('finish', resolve));
  }
}

/** 期待テキストを組み立てる。 */
class Expected {
  constructor() {
    this.text = '';
    this.first = true;
    this.pendingBlank = false;
  }
  add(line, blankBefore = false, blankAfter = false) {
    if (!this.first) this.text += this.pendingBlank || blankBefore ? '\n\n' : '\n';
    this.text += line;
    this.first = false;
    this.pendingBlank = blankAfter;
  }
  blank() {
    this.pendingBlank = true;
  }
}

const singleFrame = (top = 25, bottom = 25, side = 22) => () => [
  { x: mm(side), y: mm(top), w: A4.w - mm(side) * 2, h: A4.h - mm(top) - mm(bottom) },
];

function footer(c, pageIndex) {
  c.font(TIMES, 9);
  const s = `- ${pageIndex + 1} -`;
  c.draw(s, (A4.w - c.width(s)) / 2, A4.h - mm(14));
}

const fixtures = {};

// 1. 和文の報告書：両端揃え（文字間で調整）、段落頭の字下げ、見出し、意図的な空行、箇条書き、柱とページ番号
fixtures['ja-report'] = async (path) => {
  const ps = paragraphs(JA, 26, 11, 3, 7, '');
  const e = new Expected();
  const c = new Composer(path, singleFrame(), (c, i) => {
    c.font(GOTHIC, 8);
    c.draw('折り返しと改行 検証用文書', mm(22), mm(13));
    footer(c, i);
  });
  const body = { font: MINCHO, size: 10.5, lh: 1.75, indent: 10.5, justify: 'glyph' };
  const heading = (t) => {
    c.space(15 * 1.4);
    c.paragraph(t, { font: GOTHIC, size: 15, lh: 1.4 });
    c.space(15 * 0.8);
    e.add(t, true, true);
  };
  const para = (t) => {
    c.paragraph(t, body);
    e.add('\u3000' + t);
  };
  heading('第1章 折り返しと改行のちがい');
  ps.slice(0, 6).forEach(para);
  c.space(10.5 * 1.75);
  e.blank();
  ps.slice(6, 9).forEach(para);
  heading('第2章 見分けるための手がかり');
  para(ps[9]);
  for (const t of ['・行が右端まで届いているかどうか', '・行間が他の行より広く空いているかどうか', '・次の行が字下げで始まっているかどうか']) {
    c.paragraph(t, { ...body, indent: 0, justify: false });
    e.add(t);
  }
  ps.slice(10, 17).forEach(para);
  c.space(10.5 * 1.75);
  e.blank();
  for (const t of ['2026年12月29日', '文書整形研究会']) {
    c.paragraph(t, { ...body, indent: 0, justify: false, align: 'right' });
    e.add(t);
  }
  heading('第3章 むすび');
  ps.slice(17).forEach(para);
  await c.end();
  return e.text;
};

// 2. 和文：左揃え。字下げは全角スペースの文字。段落の途中に意図的な改行がある。
fixtures['ja-plain'] = async (path) => {
  const ps = paragraphs(JA, 12, 23, 2, 5, '');
  const e = new Expected();
  const c = new Composer(path, singleFrame(30, 30, 28), footer);
  const body = { font: GOTHIC, size: 11, lh: 1.6 };
  const para = (t) => {
    c.paragraph('\u3000' + t, body);
    e.add('\u3000' + t);
  };
  ps.slice(0, 4).forEach(para);
  c.space(11 * 1.6);
  e.blank();
  for (const t of ['拝啓', '時下ますますご清栄のこととお慶び申し上げます。', '平素は格別のご高配を賜り、厚く御礼申し上げます。']) {
    c.paragraph(t, body);
    e.add(t);
  }
  c.space(11 * 1.6);
  e.blank();
  ps.slice(4).forEach(para);
  await c.end();
  return e.text;
};

// 3. 欧文：両端揃え（単語間で調整）、ハイフネーション、段落間に空き
fixtures['en-article'] = async (path) => {
  const ps = paragraphs(EN, 22, 5, 3, 6, ' ');
  const e = new Expected();
  const c = new Composer(path, singleFrame(), footer);
  const body = { font: TIMES, size: 11, lh: 1.35, justify: 'space', hyphenate: true };
  const heading = (t) => {
    c.space(14);
    c.paragraph(t, { font: HELVETICA, size: 14, lh: 1.4 });
    c.space(6);
    e.add(t, true, true);
  };
  const para = (t) => {
    c.paragraph(t, body);
    c.space(8);
    e.add(t, true, true);
  };
  heading('1. Line breaks versus paragraph breaks');
  ps.slice(0, 9).forEach(para);
  heading('2. Telling them apart');
  ps.slice(9).forEach(para);
  await c.end();
  return e.text;
};

// 4. 欧文：左揃え（右は不揃い）、字下げで段落を示し、段落間の空きなし
fixtures['en-indent'] = async (path) => {
  const ps = paragraphs(EN, 18, 31, 3, 6, ' ');
  const e = new Expected();
  const c = new Composer(path, singleFrame(), footer);
  for (const t of ps) {
    c.paragraph(t, { font: HELVETICA, size: 10, lh: 1.35, indent: 15 });
    e.add(t);
  }
  await c.end();
  return e.text;
};

// 5. 二段組：全幅の題の下に、和文の二段組
fixtures['ja-two-column'] = async (path) => {
  const ps = paragraphs(JA, 30, 47, 3, 6, '');
  const e = new Expected();
  const side = mm(20);
  const gutter = 9.5 * 2;
  const colW = (A4.w - side * 2 - gutter) / 2;
  const c = new Composer(
    path,
    (i) => {
      const top = i === 0 ? mm(45) : mm(25);
      const h = A4.h - top - mm(25);
      return [
        { x: side, y: top, w: colW, h },
        { x: side + colW + gutter, y: top, w: colW, h },
      ];
    },
    (c, i) => {
      footer(c, i);
      if (i === 0) {
        c.font(GOTHIC, 16);
        const t = '二段組の紙面から文章を取り出す';
        c.draw(t, (A4.w - c.width(t)) / 2, mm(25));
      }
    },
  );
  e.add('二段組の紙面から文章を取り出す', false, true);
  for (const t of ps) {
    c.paragraph(t, { font: MINCHO, size: 9.5, lh: 1.7, indent: 9.5, justify: 'glyph' });
    e.add('\u3000' + t);
  }
  await c.end();
  return e.text;
};

// 6. 和文の混在文書：段落間に半行の空き（字下げあり）、ぶら下げの番号つきリスト、左右を狭めた引用、欧文の段落
fixtures['ja-mixed'] = async (path) => {
  const ps = paragraphs(JA, 12, 71, 3, 6, '');
  const en = paragraphs(EN, 2, 9, 4, 5, ' ');
  const e = new Expected();
  const c = new Composer(path, singleFrame(), footer);
  const size = 10.5;
  const body = { font: MINCHO, size, lh: 1.7, indent: size, justify: 'glyph' };
  c.paragraph('混在する文書の例', { font: GOTHIC, size: 15, lh: 1.4 });
  c.space(15 * 0.8);
  e.add('混在する文書の例', false, true);
  // 字下げつきの段落のあいだに半行の空き：空行にはしない
  ps.slice(0, 2).forEach((t) => {
    c.paragraph(t, body);
    c.space(size * 1.7 * 0.5);
    e.add('\u3000' + t);
  });
  c.space(size * 1.7 * 0.5);
  e.blank();
  // 番号つきリスト。2 行目以降は番号の幅だけ下がる（ぶら下げ）
  ['（1）' + ps[4], '（2）' + ps[5], '（3）' + ps[6]].forEach((t) => {
    c.paragraph(t, { ...body, indent: 0, rest: size * 2.5 });
    e.add(t);
  });
  c.space(size * 1.7);
  e.blank();
  // 左右を 3 字ずつ狭めた引用
  c.paragraph(ps[7] + ps[8], { ...body, indent: 0, dx: size * 3, dr: size * 3 });
  e.add(ps[7] + ps[8]);
  c.space(size * 1.7);
  e.blank();
  c.paragraph(ps[9], body);
  e.add('\u3000' + ps[9]);
  c.space(size * 1.7);
  e.blank();
  en.forEach((t) => {
    c.paragraph(t, { font: TIMES, size: 11, lh: 1.4, justify: 'space', hyphenate: true });
    c.space(8);
    e.add(t, true, true);
  });
  c.space(size);
  ps.slice(10).forEach((t) => {
    c.paragraph(t, body);
    e.add('\u3000' + t);
  });
  await c.end();
  return e.text;
};

for (const [name, make] of Object.entries(fixtures)) {
  const text = await make(join(outDir, `${name}.pdf`));
  writeFileSync(join(outDir, `${name}.expected.txt`), text);
  console.log('wrote', name);
}
