/** 画像の中の、罫線で囲まれた表を読む。 */
import { describe, expect, it } from 'vitest';
import type { DetectedLine, ReadLine } from '../src/adapters/ndl/pipeline';
import { afterPrefix, contextsFor, settle, withTableLines } from '../src/adapters/ndl/pipeline';
import { pageFromNdlLines, takeTables } from '../src/adapters/ocr';
import { findTables } from '../src/adapters/tables';
import type { Table } from '../src/adapters/tables';
import { defaultOptions, reflowPages } from '../src/core';
import { joinCellLines } from '../src/core/table';

/** 試しに描くための画像。字は、字の大きさの四角を並べて表す（フォントに左右されないように）。 */
class Picture {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
    ground = 255,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4).fill(ground);
  }
  rect(x: number, y: number, w: number, h: number, gray: number): this {
    for (let j = Math.max(0, y); j < Math.min(this.height, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(this.width, x + w); i++) {
        this.data.fill(gray, (j * this.width + i) * 4, (j * this.width + i) * 4 + 3);
      }
    }
    return this;
  }
  /** 1 行の字。chars 字ぶんの四角を、字間を空けて並べる。 */
  text(x: number, y: number, chars: number, em: number, gray: number): this {
    for (let i = 0; i < chars; i++) this.rect(x + i * em + 2, y + 2, em - 4, em - 4, gray);
    return this;
  }
  tables(em: number): Table[] {
    return findTables(this.data, this.width, this.height, em);
  }
}

const EM = 20;

interface Grid {
  xs: number[];
  ys: number[];
  /** 罫線の太さと色 */
  rule?: number;
  color?: number;
}

/** 格子の罫線を引く。 */
function grid(picture: Picture, { xs, ys, rule = 1, color = 180 }: Grid): Picture {
  for (const y of ys) picture.rect(xs[0], y, xs[xs.length - 1] - xs[0] + rule, rule, color);
  for (const x of xs) picture.rect(x, ys[0], rule, ys[ys.length - 1] - ys[0] + rule, color);
  return picture;
}

/** セルに、lines 行の字を書く。 */
function fill(picture: Picture, g: Grid, row: number, column: number, lines: number[], gray = 20): Picture {
  lines.forEach((chars, i) => picture.text(g.xs[column] + 12, g.ys[row] + 10 + i * 28, chars, EM, gray));
  return picture;
}

const shape = (table: Table) => table.cells.map((cell) => cell.lines.length).join('');

describe('罫線で囲まれた表を見つける', () => {
  const G: Grid = { xs: [30, 230, 340, 450], ys: [60, 110, 190, 270] };
  const basic = (picture = new Picture(480, 330), g = G, ink = 20) => {
    grid(picture, g);
    fill(picture, g, 0, 0, [2], ink);
    fill(picture, g, 0, 1, [2], ink);
    fill(picture, g, 0, 2, [2], ink);
    fill(picture, g, 1, 0, [7, 6], ink);
    fill(picture, g, 1, 1, [3, 2], ink);
    fill(picture, g, 1, 2, [2], ink);
    fill(picture, g, 2, 0, [7, 5], ink);
    fill(picture, g, 2, 2, [3], ink);
    return picture;
  };

  it('行と列の数、セルの中の行を取り出す', () => {
    const [table, ...rest] = basic().tables(EM);
    expect(rest).toEqual([]);
    expect([table.rows, table.columns]).toEqual([3, 3]);
    // セルごとの行の数（空のセルは 0）
    expect(shape(table)).toBe('111221201');
    const cell = table.cells.find((c) => c.row === 1 && c.column === 0)!;
    expect(cell.lines).toEqual([
      { x0: 44, y0: 122, x1: 180, y1: 138 },
      { x0: 44, y0: 150, x1: 160, y1: 166 },
    ]);
    // セルの範囲は、罫線の内側
    expect(cell.box.x0).toBeGreaterThan(30);
    expect(cell.box.x1).toBeLessThanOrEqual(230);
    expect(cell.box.y0).toBeGreaterThan(110);
    expect(cell.box.y1).toBeLessThanOrEqual(190);
  });

  it('暗い地に明るい字の表も読む', () => {
    const picture = basic(new Picture(480, 330, 10), { ...G, color: 80 }, 230);
    expect(picture.tables(EM).map(shape)).toEqual(['111221201']);
  });

  it('文字が少なくて、ほとんどが地の色の画像でも読む', () => {
    const picture = new Picture(1600, 1200);
    const g = { xs: [30, 230, 340], ys: [60, 110, 160] };
    grid(picture, g);
    for (const [row, column] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ])
      fill(picture, g, row, column, [2]);
    expect(picture.tables(EM).map(shape)).toEqual(['1111']);
  });

  it('太い罫線、二重の罫線でも、1 本の罫線として数える', () => {
    expect(
      basic(new Picture(480, 330), { ...G, rule: 3 })
        .tables(EM)
        .map(shape),
    ).toEqual(['111221201']);
    const double = basic();
    for (const y of G.ys) double.rect(30, y + 3, 421, 1, 180);
    expect(double.tables(EM).map(shape)).toEqual(['111221201']);
  });

  it('見出しに色が敷かれ、行が縞になっていて、罫線が薄い表も読む', () => {
    const picture = new Picture(480, 330);
    picture.rect(30, 60, 420, 50, 60); // 濃い色の見出し
    picture.rect(30, 190, 420, 80, 246); // 縞
    basic(picture, { ...G, color: 225 });
    // 見出しは白抜き
    for (const column of [0, 1, 2]) picture.text(G.xs[column] + 12, 70, 2, EM, 250);
    expect(picture.tables(EM).map(shape)).toEqual(['111221201']);
  });

  it('行間が詰まっていて、上下の行の字がつながって見えるセルも、行に分ける', () => {
    const picture = new Picture(480, 200);
    const g = { xs: [30, 230, 430], ys: [30, 100, 170] };
    grid(picture, g);
    fill(picture, g, 0, 0, [3]);
    fill(picture, g, 0, 1, [3]);
    fill(picture, g, 1, 1, [2]);
    // 2 行が、1 字ぶんの細い線でつながっている
    picture.text(42, 110, 6, EM, 20).text(42, 132, 5, EM, 20).rect(60, 126, 2, 10, 20);
    const [table] = picture.tables(EM);
    expect(shape(table)).toBe('1121');
  });

  it('「二」のように、字の中に何もない高さのある行を、2 行に分けない', () => {
    const picture = new Picture(480, 200);
    const g = { xs: [30, 230, 430], ys: [30, 100, 170] };
    grid(picture, g);
    fill(picture, g, 0, 0, [3]);
    fill(picture, g, 0, 1, [3]);
    fill(picture, g, 1, 0, [3]);
    picture.rect(250, 122, 14, 3, 20).rect(248, 134, 18, 3, 20);
    const [table] = picture.tables(EM);
    expect(shape(table)).toBe('1111');
    expect(table.cells[3].lines).toEqual([{ x0: 248, y0: 122, x1: 266, y1: 137 }]);
  });

  it('ごく小さい点（紙の汚れ）は、字として数えない', () => {
    const picture = basic();
    picture.rect(400, 240, 2, 2, 20);
    expect(picture.tables(EM).map(shape)).toEqual(['111221201']);
  });

  it('表が 2 つあれば、2 つとも見つける', () => {
    const picture = new Picture(480, 700);
    basic(picture);
    const lower = { xs: [30, 200, 400], ys: [400, 450, 500] };
    grid(picture, lower);
    for (const [row, column] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ])
      fill(picture, lower, row, column, [3]);
    expect(picture.tables(EM).map(shape).sort()).toEqual(['111221201', '1111'].sort());
  });

  describe('表として扱わないもの', () => {
    it('罫線のない画像', () => {
      const picture = new Picture(480, 330);
      for (let i = 0; i < 6; i++) picture.text(30, 40 + i * 30, 18, EM, 20);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('1 つの枠で囲んだだけの文章', () => {
      const picture = new Picture(480, 330);
      grid(picture, { xs: [30, 450], ys: [60, 200] });
      picture.text(50, 80, 15, EM, 20).text(50, 110, 12, EM, 20);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('見出しの下にしか罫線のない表', () => {
      const picture = new Picture(480, 330);
      picture.rect(30, 110, 420, 1, 180);
      for (const y of [70, 130, 170]) picture.text(40, y, 3, EM, 20).text(240, y, 3, EM, 20);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('セルが結合されていて、途中までしかない罫線のある表', () => {
      const picture = basic();
      // 見出しの行の、2 列めと 3 列めのあいだの罫線を消す
      picture.rect(340, 61, 1, 49, 255);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('目盛りの線が格子になっているグラフ（線がセルの端まで届いている）', () => {
      const picture = new Picture(480, 330);
      const g = { xs: [60, 160, 260, 360], ys: [40, 100, 160, 220] };
      grid(picture, g);
      // 折れ線が、セルの端から端へ通っている
      for (let x = 60; x < 360; x++) picture.rect(x, 210 - Math.round((x - 60) * 0.5), 3, 3, 40);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('字より大きなもの（図）の入ったセルのある格子', () => {
      const picture = new Picture(480, 330);
      const g = { xs: [30, 230, 430], ys: [30, 150, 270] };
      grid(picture, g);
      picture.rect(60, 50, 90, 80, 90).rect(260, 50, 90, 80, 90).rect(60, 170, 90, 80, 90).rect(260, 170, 90, 80, 90);
      expect(picture.tables(EM)).toEqual([]);
    });

    it('ほとんどのセルが空の格子（方眼や記入用紙）', () => {
      const picture = new Picture(480, 330);
      const g = { xs: [30, 130, 230, 330, 430], ys: [30, 90, 150, 210, 270] };
      grid(picture, g);
      fill(picture, g, 0, 0, [2]);
      fill(picture, g, 1, 1, [2]);
      expect(picture.tables(EM)).toEqual([]);
    });
  });

  it('大きな表でも、時間がかからない', () => {
    const rows = 60;
    const columns = 14;
    const g = {
      xs: Array.from({ length: columns + 1 }, (_, i) => 20 + i * 160),
      ys: Array.from({ length: rows + 1 }, (_, i) => 20 + i * 38),
    };
    const picture = new Picture(2300, 2330);
    grid(picture, g);
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) fill(picture, g, row, column, [4]);
    const started = performance.now();
    const [table] = picture.tables(EM);
    expect([table.rows, table.columns]).toEqual([rows, columns]);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('表の中の行を、セルごとに切り出した行に置き換える', () => {
  const table: Table = {
    box: { x0: 30, y0: 60, x1: 451, y1: 191 },
    rows: 2,
    columns: 2,
    cells: [
      { row: 0, column: 0, box: { x0: 33, y0: 63, x1: 229, y1: 109 }, lines: [{ x0: 44, y0: 72, x1: 84, y1: 90 }] },
      { row: 0, column: 1, box: { x0: 233, y0: 63, x1: 449, y1: 109 }, lines: [{ x0: 244, y0: 72, x1: 262, y1: 90 }] },
      {
        row: 1,
        column: 0,
        box: { x0: 33, y0: 113, x1: 229, y1: 189 },
        lines: [
          { x0: 44, y0: 122, x1: 204, y1: 140 },
          { x0: 44, y0: 150, x1: 124, y1: 168 },
        ],
      },
      { row: 1, column: 1, box: { x0: 233, y0: 113, x1: 449, y1: 189 }, lines: [] },
    ],
  };
  const detected = (x0: number, y0: number, x1: number, y1: number): DetectedLine => ({
    box: { x0, y0, x1, y1 },
    score: 0.9,
    tier: 30,
    title: false,
  });

  it('表の中で見つかっていた行は捨て、表の外の行は残す', () => {
    const outside = detected(30, 10, 400, 30);
    // 行を見つけるモデルが、2 つのセルをまたいで 1 つの行にまとめたもの
    const merged = detected(40, 70, 270, 92);
    const lines = withTableLines([outside, merged], [table], EM);
    expect(lines[0]).toBe(outside);
    expect(lines).toHaveLength(5);
    expect(lines.slice(1).map((l) => [l.cell!.row, l.cell!.column])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 0],
    ]);
    expect(lines.slice(1).every((l) => l.cell!.rows === 2 && l.cell!.columns === 2 && l.cell!.table === 0)).toBe(true);
  });

  it('切り出す範囲は、字のまわりに余白をつけ、セルの外には出さない', () => {
    const [, , wide] = withTableLines([], [table], EM);
    expect(wide.box).toEqual({ x0: 42, y0: 120, x1: 206, y1: 142 });
    expect(wide.short).toBeUndefined();
    // 短い行は、左右を広めにとる
    const [short] = withTableLines([], [table], EM);
    expect(short.short).toBe(true);
    expect(short.box).toEqual({ x0: 38, y0: 70, x1: 90, y1: 92 });
    // セルの端に近い字でも、セルの外には出さない
    const edge: Table = { ...table, cells: [{ ...table.cells[0], lines: [{ x0: 34, y0: 64, x1: 74, y1: 82 }] }] };
    expect(withTableLines([], [edge], EM)[0].box).toEqual({ x0: 33, y0: 63, x1: 80, y1: 84 });
  });

  it('まるい 1 字には、しるしをつける（数字の 0 は縦に長いので、つけない）', () => {
    const [, round] = withTableLines([], [table], EM);
    expect(round.round).toBe(true);
    const zero: Table = { ...table, cells: [{ ...table.cells[1], lines: [{ x0: 244, y0: 72, x1: 256, y1: 90 }] }] };
    expect(withTableLines([], [zero], EM)[0].round).toBeUndefined();
  });

  it('見つかっていた行のうち、切り出した行のどれとも重ならないものは、そのセルの行として残す', () => {
    // 右下のセルには、字として拾えなかった薄い字がある（行を見つけるモデルは、行として見つけている）
    const faint = detected(244, 140, 330, 162);
    const lines = withTableLines([faint], [table], EM);
    const kept = lines.filter((l) => l.cell!.row === 1 && l.cell!.column === 1);
    expect(kept).toHaveLength(1);
    expect(kept[0].box).toEqual(faint.box);
    expect(kept[0].score).toBe(0.9);
    // 罫線の上にあって、どのセルにも入らないものは、捨てる
    expect(withTableLines([detected(40, 104, 200, 116)], [table], EM).every((l) => l.score === 1)).toBe(true);
  });

  it('表がなければ、何も変えない', () => {
    const found = [detected(30, 10, 400, 30)];
    expect(withTableLines(found, [], EM)).toBe(found);
  });
});

describe('短い行を、確かに読めた行と並べて読み直す', () => {
  const chars = (text: string, p = 1) => Array.from(text).map((ch) => ({ ch, p }));

  it('読み取った並びから、左に置いた字を除いた残りを採る', () => {
    expect(afterPrefix(chars('522 /'), '522')).toEqual({ text: '/', confidence: 1 });
    // 空白の有無は問わない
    expect(afterPrefix(chars('新版旧版'), '新版')).toEqual({ text: '旧版', confidence: 1 });
    expect(afterPrefix(chars('27 / 528'), '27 /')).toEqual({ text: '528', confidence: 1 });
    // 確からしさは、残りの字だけから求める
    expect(afterPrefix([...chars('共有 '), { ch: '×', p: 0.6 }], '共有')).toEqual({ text: '×', confidence: 0.6 });
  });

  it('左に置いた字が読み取った並びの先頭にないとき、残りがないときは、読めなかったものとする', () => {
    expect(afterPrefix(chars('523 /'), '522')).toBeNull();
    expect(afterPrefix(chars('522'), '522')).toBeNull();
    expect(afterPrefix(chars('52'), '522')).toBeNull();
  });

  it('そのまま読んだ結果と同じなら、変えない', () => {
    expect(settle({ text: '旧版', confidence: 0.8 }, [{ text: '旧版', confidence: 0.99 }])).toBeNull();
  });

  it('並べて読んだ結果がはっきりしていれば、それを採る', () => {
    const sure = { text: '/', confidence: 1 };
    expect(settle({ text: '-', confidence: 0.6 }, [sure])).toBe(sure);
    // そのままでは読めなかった行（捨てていた行）も拾う
    expect(settle(null, [sure])).toBe(sure);
  });

  it('はっきりしないときは、もう 1 つの結果と合うものを採る', () => {
    const plain = { text: 'x', confidence: 0.8 };
    const first = { text: '×', confidence: 0.58 };
    expect(settle(plain, [first, { text: '×', confidence: 0.7 }])).toBe(first);
    expect(settle(plain, [first, { text: 'x', confidence: 0.7 }])).toBeNull();
    // 3 つとも食い違うときは、並べて読んだうちの確かなほう
    const second = { text: 'りんご', confidence: 0.9 };
    expect(settle({ text: 'りんで', confidence: 0.9 }, [{ text: '0んご', confidence: 0.65 }, second])).toBe(second);
  });

  it('確からしさの低い結果しかなければ、変えない', () => {
    expect(settle({ text: '-', confidence: 0.7 }, [{ text: '!', confidence: 0.4 }])).toBeNull();
    expect(settle(null, [])).toBeNull();
  });

  it('並べる相手は、同じセルのすぐ上の行、同じ行に並ぶとなりのセルの行、近くの行の順に選ぶ', () => {
    const line = (row: number, column: number, x0: number, y0: number, table = 0): DetectedLine => ({
      box: { x0, y0, x1: x0 + 60, y1: y0 + 20 },
      score: 1,
      tier: 30,
      title: false,
      cell: { table, row, column, rows: 3, columns: 3 },
    });
    const target = line(1, 2, 400, 130);
    const above = { line: line(1, 2, 400, 100), text: '522' };
    const beside = { line: line(1, 0, 40, 128), text: 'に使った4文書' };
    const far = { line: line(0, 0, 40, 60), text: '文書' };
    const other = { line: line(1, 1, 200, 130, 1), text: 'ほかの表' };
    const picked = contextsFor(target, [far, other, beside, above]);
    expect(picked.map((c) => c.text)).toEqual(['522', 'に使った4文書', '文書']);
    // 上下の位置をそろえて並べるのは、同じ行に並ぶとなりのセルの行だけ
    expect(picked.map((c) => c.aligned)).toEqual([false, true, false]);
    // 下の行は、上の行としては選ばない
    const below = { line: line(1, 2, 400, 160), text: '528' };
    expect(contextsFor(target, [below, beside]).map((c) => c.text)).toEqual(['に使った4文書', '528']);
  });
});

describe('読んだ表を文章に復元する', () => {
  const SIZE = 30;
  const row = (text: string, x: number, y: number): ReadLine => {
    const box = { x0: x, y0: y, x1: x + Array.from(text).length * SIZE, y1: y + SIZE };
    return { box, vertical: false, score: 0.95, confidence: 1, segments: [{ box, text }] };
  };
  const cell = (text: string, r: number, c: number, x: number, y: number, rows = 3, columns = 3): ReadLine => ({
    ...row(text, x, y),
    cell: { table: 0, row: r, column: c, rows, columns },
  });
  /** 文章のあいだに、セルの中で折り返された表がある紙面 */
  const lines = [
    row('結果', 40, 40),
    row('文書をいろいろな幅で折り返し、もとの文書に', 40, 110),
    row('戻るかを数えました。', 40, 146),
    cell('文書', 0, 0, 200, 260),
    cell('旧版', 0, 1, 560, 260),
    cell('新版', 0, 2, 800, 260),
    cell('判断を作るとき', 1, 0, 90, 340),
    cell('に使った4文書', 1, 0, 90, 380),
    cell('27 /', 1, 1, 540, 340),
    cell('528', 1, 1, 540, 380),
    cell('522', 1, 2, 800, 340),
    cell('/', 1, 2, 800, 380),
    cell('528', 1, 2, 800, 420),
    cell('作るときに見て', 2, 0, 90, 500),
    cell('いない4文書', 2, 0, 90, 540),
    cell('未計測', 2, 1, 540, 540),
    cell('496', 2, 2, 800, 500),
    cell('/', 2, 2, 800, 540),
    cell('528', 2, 2, 800, 580),
    row('できるようになったこと', 40, 700),
  ];
  const reflow = (read: ReadLine[], options = defaultOptions) =>
    reflowPages([pageFromNdlLines(read, 1000, 800)], options, 'ocr').text;

  it('Markdown の表にして、もとの位置に置き、前後を空行で分ける', () => {
    expect(reflow(lines)).toBe(
      [
        '結果',
        '',
        '文書をいろいろな幅で折り返し、もとの文書に戻るかを数えました。',
        '',
        '| 文書 | 旧版 | 新版 |',
        '| --- | --- | --- |',
        '| 判断を作るときに使った4文書 | 27 / 528 | 522 / 528 |',
        '| 作るときに見ていない4文書 | 未計測 | 496 / 528 |',
        '',
        'できるようになったこと',
      ].join('\n'),
    );
  });

  it('読む順に関係なく、同じ結果になる', () => {
    expect(reflow([...lines].reverse())).toBe(reflow(lines));
  });

  it('「罫線の表をMarkdownの表にする」を切ると、セルをタブで区切る', () => {
    const text = reflow(lines, { ...defaultOptions, markdownTables: false });
    expect(text).toContain('\n\n文書\t旧版\t新版\n判断を作るときに使った4文書\t27 / 528\t522 / 528\n');
    expect(text).not.toContain('|');
  });

  it('空のセルは空のまま、セルの中の縦棒は Markdown の区切りと紛れないようにする', () => {
    const read = [
      cell('名前', 0, 0, 100, 100, 2, 3),
      cell('値', 0, 1, 400, 100, 2, 3),
      cell('備考', 0, 2, 700, 100, 2, 3),
      cell('a|b', 1, 0, 100, 160, 2, 3),
      cell('なし', 1, 2, 700, 160, 2, 3),
    ];
    expect(reflow(read)).toBe(['| 名前 | 値 | 備考 |', '| --- | --- | --- |', '| a\\|b | | なし |'].join('\n'));
  });

  it('和文の中の括弧は、セルごとに全角にする（英数字だけのセルは、そのまま）', () => {
    const read = [
      cell('項目', 0, 0, 100, 100, 2, 2),
      cell('単位', 0, 1, 500, 100, 2, 2),
      cell('読み込むデータの大きさ', 1, 0, 100, 160, 2, 2),
      cell('(合計)', 1, 0, 100, 200, 2, 2),
      cell('(KB)', 1, 1, 500, 160, 2, 2),
    ];
    expect(reflow(read)).toContain('| 読み込むデータの大きさ（合計） | (KB) |');
  });

  it('括弧や句読点の隣に読まれた空白は、本文と同じように詰める（字のあいだの空白を残す設定では、残す）', () => {
    const read = [
      cell('確認', 0, 0, 100, 100, 2, 1),
      cell('10件すべてが 「見つかり', 1, 0, 100, 160, 2, 1),
      cell('ません」 (404)を返す', 1, 0, 100, 200, 2, 1),
    ];
    expect(reflow(read)).toBe(['| 確認 |', '| --- |', '| 10件すべてが「見つかりません」（404）を返す |'].join('\n'));
    expect(reflow(read, { ...defaultOptions, cjkSpaces: 'keep' })).toContain('10件すべてが 「見つかりません」');
  });

  it('セルの中の行は、和文なら詰めて、英数字どうしなら空白で区切ってつなぐ', () => {
    expect(joinCellLines(['判断を作るとき', 'に使った4文書'])).toBe('判断を作るときに使った4文書');
    expect(joinCellLines(['522', '/', '528'])).toBe('522 / 528');
    expect(joinCellLines(['Joins lines that were broken', 'at the right edge'])).toBe(
      'Joins lines that were broken at the right edge',
    );
    expect(joinCellLines(['合計', '2024', '年度'])).toBe('合計2024年度');
    expect(joinCellLines([' ', '未計測', ''])).toBe('未計測');
  });

  describe('ページの上の端にある表', () => {
    /** 各ページの上の端（ヘッダーを探す範囲）に、同じ見出しで、数字だけが違う表がある */
    const page = (id: string, name: string, extra: ReadLine[] = []) =>
      pageFromNdlLines(
        [
          cell('ID', 0, 0, 100, 20, 2, 2),
          cell('Name', 0, 1, 400, 20, 2, 2),
          cell(id, 1, 0, 100, 50, 2, 2),
          cell(name, 1, 1, 400, 50, 2, 2),
          ...extra,
        ],
        1000,
        800,
      );

    it('どのページの表も、ヘッダーやページ番号として取り除かない', () => {
      const result = reflowPages([page('1', 'Item1'), page('2', 'Item2')], defaultOptions, 'ocr');
      expect(result.stats.removed).toBe(0);
      for (const word of ['Item1', 'Item2', '| 1 |', '| 2 |']) expect(result.text.split(word)).toHaveLength(2);
      expect(result.text.split('| ID | Name |')).toHaveLength(3);
    });

    it('ページごとの表は、空行で分ける（2 つめの表の見出しが、データの行に見えないように）', () => {
      const markdown = reflowPages([page('1', 'Item1'), page('2', 'Item2')], defaultOptions, 'ocr').text;
      expect(markdown).toBe(
        ['| ID | Name |', '| --- | --- |', '| 1 | Item1 |', '', '| ID | Name |', '| --- | --- |', '| 2 | Item2 |'].join(
          '\n',
        ),
      );
      const plain = { ...defaultOptions, markdownTables: false, stripHeaderFooter: false };
      expect(reflowPages([page('1', 'Item1'), page('2', 'Item2')], plain, 'ocr').text).toBe(
        'ID\tName\n1\tItem1\n\nID\tName\n2\tItem2',
      );
    });

    it('表のないページの、くり返し出る柱とページ番号は、これまでどおり取り除く', () => {
      const body = (text: string, n: number) =>
        pageFromNdlLines(
          [row('年次報告書', 40, 20), row(text, 40, 300), row('つづきの行です。', 40, 340), row(String(n), 480, 770)],
          1000,
          800,
        );
      const result = reflowPages([body('一ページめの本文', 1), body('二ページめの本文', 2)], defaultOptions, 'ocr');
      expect(result.stats.removed).toBe(4);
      expect(result.text).not.toContain('年次報告書');
      expect(result.text).toContain('一ページめの本文');
      expect(result.text).toContain('二ページめの本文');
    });
  });

  it('表のあとに続く文章と、表が 2 つある紙面', () => {
    const second = (text: string, r: number, c: number, x: number, y: number): ReadLine => ({
      ...row(text, x, y),
      cell: { table: 1, row: r, column: c, rows: 2, columns: 2 },
    });
    const read = [
      cell('品名', 0, 0, 100, 100, 2, 2),
      cell('数', 0, 1, 500, 100, 2, 2),
      cell('りんご', 1, 0, 100, 160, 2, 2),
      cell('12', 1, 1, 500, 160, 2, 2),
      row('2つめの表です。', 40, 300),
      second('名前', 0, 0, 100, 400),
      second('内線', 0, 1, 500, 400),
      second('山田', 1, 0, 100, 460),
      second('1201', 1, 1, 500, 460),
      row('以上です。', 40, 600),
    ];
    expect(reflow(read)).toBe(
      [
        '| 品名 | 数 |',
        '| --- | --- |',
        '| りんご | 12 |',
        '',
        '2つめの表です。',
        '',
        '| 名前 | 内線 |',
        '| --- | --- |',
        '| 山田 | 1201 |',
        '',
        '以上です。',
      ].join('\n'),
    );
  });
});

describe('欧文の認識（Tesseract）で読んだ表', () => {
  const word = (text: string, x0: number, y0: number, x1: number, y1: number) => ({
    text,
    bbox: { x0, y0, x1, y1 },
    confidence: 95,
  });
  const line = (...words: ReturnType<typeof word>[]) => ({
    bbox: {
      x0: Math.min(...words.map((w) => w.bbox.x0)),
      y0: Math.min(...words.map((w) => w.bbox.y0)),
      x1: Math.max(...words.map((w) => w.bbox.x1)),
      y1: Math.max(...words.map((w) => w.bbox.y1)),
    },
    words,
  });
  const table: Table = {
    box: { x0: 30, y0: 60, x1: 631, y1: 201 },
    rows: 2,
    columns: 2,
    cells: [
      { row: 0, column: 0, box: { x0: 33, y0: 63, x1: 329, y1: 109 }, lines: [{ x0: 44, y0: 76, x1: 124, y1: 94 }] },
      { row: 0, column: 1, box: { x0: 333, y0: 63, x1: 629, y1: 109 }, lines: [{ x0: 344, y0: 76, x1: 424, y1: 94 }] },
      {
        row: 1,
        column: 0,
        box: { x0: 33, y0: 113, x1: 329, y1: 199 },
        lines: [
          { x0: 44, y0: 122, x1: 300, y1: 140 },
          { x0: 44, y0: 150, x1: 200, y1: 168 },
        ],
      },
      {
        row: 1,
        column: 1,
        box: { x0: 333, y0: 113, x1: 629, y1: 199 },
        lines: [{ x0: 344, y0: 122, x1: 374, y1: 140 }],
      },
    ],
  };

  it('読めた語を、位置でセルに割り振る（となりのセルとつながった行も、語ごとに分ける）', async () => {
    const read = [
      line(word('Intro', 30, 20, 90, 40), word('text.', 100, 20, 150, 40)),
      line(word('Setting', 44, 76, 124, 94), word('Default', 344, 76, 424, 94)),
      // 1 行として読まれているが、2 つのセルにまたがっている
      line(
        word('Joins', 44, 122, 100, 140),
        word('lines', 110, 122, 160, 140),
        word('that', 170, 122, 210, 140),
        word('On', 344, 122, 374, 140),
      ),
      line(word('were', 44, 150, 90, 168), word('broken', 100, 150, 170, 168)),
      line(word('Outro.', 30, 230, 100, 250)),
    ];
    const reread = async () => {
      throw new Error('読み直さないはず');
    };
    const taken = await takeTables(read, [table], reread);
    expect(taken.tables.map((t) => t.rows)).toEqual([
      [
        ['Setting', 'Default'],
        ['Joins lines that were broken', 'On'],
      ],
    ]);
    // 表の中の語は、本文から外す
    expect(taken.lines.map((l) => l.words.map((w) => w.text).join(' '))).toEqual(['Intro text.', 'Outro.']);
  });

  it('枠をまたいで読まれた語のあるセルと、語のないセルは、そのセルだけを読み直す', async () => {
    const read = [
      line(word('Setting', 44, 76, 124, 94), word('Default', 344, 76, 424, 94)),
      // 「that」と、となりのセルの「On」が、1 語として読まれている
      line(word('Joins', 44, 122, 100, 140), word('lines', 110, 122, 160, 140), word('thatOn', 170, 122, 374, 140)),
      line(word('were', 44, 150, 90, 168), word('broken', 100, 150, 170, 168)),
    ];
    const asked: number[] = [];
    const reread = async (box: { x0: number }) => {
      asked.push(box.x0);
      return box.x0 === 33
        ? [
            line(word('Joins', 44, 122, 100, 140), word('lines', 110, 122, 160, 140), word('that', 170, 122, 210, 140)),
            line(word('were', 44, 150, 90, 168), word('broken', 100, 150, 170, 168)),
          ]
        : [line(word('On', 344, 122, 374, 140))];
    };
    const taken = await takeTables(read, [table], reread);
    expect(asked).toEqual([33, 333]);
    expect(taken.tables[0].rows).toEqual([
      ['Setting', 'Default'],
      ['Joins lines that were broken', 'On'],
    ]);
    expect(taken.lines).toEqual([]);
  });

  describe('読めていた語を落とさない', () => {
    const texts = (taken: Awaited<ReturnType<typeof takeTables>>) =>
      [...taken.tables.flatMap((t) => t.rows.flat()), ...taken.lines.flatMap((l) => l.words.map((w) => w.text))].join(
        ' ',
      );
    const read = [
      line(word('X', 44, 76, 60, 94), word('B', 344, 76, 360, 94)),
      line(word('C', 44, 122, 60, 140), word('D', 344, 122, 360, 140)),
    ];
    /** 左上のセルだけ、字のある高さが見つかっていない */
    const missed: Table = { ...table, cells: table.cells.map((c, i) => (i === 0 ? { ...c, lines: [] } : c)) };

    it('字のある高さが見つからなかったセルでも、読めていた語はそのセルに入れる', async () => {
      const taken = await takeTables(read, [missed], async () => []);
      expect(taken.tables[0].rows).toEqual([
        ['X', 'B'],
        ['C', 'D'],
      ]);
      expect(texts(taken).split('X')).toHaveLength(2);
      expect(taken.lines).toEqual([]);
    });

    it('ほんとうに空のセルには、字を足さない', async () => {
      const asked: unknown[] = [];
      const taken = await takeTables(read.slice(1), [missed], async (box) => {
        asked.push(box);
        return [];
      });
      expect(taken.tables[0].rows).toEqual([
        ['', ''],
        ['C', 'D'],
      ]);
      // 右上のセルは、字があるのに語がないので、読み直す。左上のセルは、読み直さない
      expect(asked).toEqual([table.cells[1].box]);
    });

    it('読み直しても何も読めなかったセルは、はじめに読めていた語を使う', async () => {
      const crossing = [
        line(word('Setting', 44, 76, 124, 94), word('Default', 344, 76, 424, 94)),
        line(word('Joins', 44, 122, 100, 140), word('thatOn', 170, 122, 374, 140)),
      ];
      const taken = await takeTables(crossing, [table], async () => []);
      for (const text of ['Setting', 'Default', 'Joins', 'thatOn']) expect(texts(taken).split(text)).toHaveLength(2);
    });

    it('罫線を字として読んだものは、表にも本文にも残さない', async () => {
      const withRule = [line(word('X', 44, 76, 60, 94), word('|', 328, 70, 334, 100), word('B', 344, 76, 360, 94))];
      const taken = await takeTables(withRule, [table], async () => []);
      expect(texts(taken)).not.toContain('|');
      expect(taken.tables[0].rows[0]).toEqual(['X', 'B']);
    });

    it('セルを読み直す回数には上限があり、超えたぶんは、はじめに読めていた語を使う', async () => {
      const columns = 40;
      const wide: Table = {
        box: { x0: 0, y0: 0, x1: columns * 100, y1: 100 },
        rows: 2,
        columns,
        cells: Array.from({ length: 2 * columns }, (_, i) => {
          const [r, c] = [Math.floor(i / columns), i % columns];
          const box = { x0: c * 100 + 2, y0: r * 50 + 2, x1: c * 100 + 98, y1: r * 50 + 48 };
          return {
            row: r,
            column: c,
            box,
            lines: [{ x0: box.x0 + 10, y0: box.y0 + 10, x1: box.x0 + 60, y1: box.y0 + 30 }],
          };
        }),
      };
      // どの語も、右のセルまではみ出して読まれている
      const words = wide.cells.map((c) =>
        word(`w${c.row}-${c.column}`, c.box.x0 + 10, c.box.y0 + 10, c.box.x1 + 40, c.box.y0 + 30),
      );
      let count = 0;
      const taken = await takeTables(
        [line(...words.slice(0, columns)), line(...words.slice(columns))],
        [wide],
        async () => {
          count++;
          return [];
        },
      );
      expect(count).toBeLessThanOrEqual(24);
      const all = texts(taken).split(' ');
      for (const w of words) expect(all.filter((text) => text === w.text)).toHaveLength(1);
    });
  });

  it('表がなければ、何も変えない', async () => {
    const read = [line(word('Plain', 30, 20, 90, 40))];
    const taken = await takeTables(read, [], async () => []);
    expect(taken).toEqual({ lines: read, tables: [] });
  });
});
