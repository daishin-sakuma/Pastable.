/** NDLOCR-Lite を使った文字認識のうち、モデルを動かさずに確かめられる部分。 */
import { describe, expect, it } from 'vitest';
import { parseCharset } from '../src/adapters/ndl/models';
import type { ReadLine } from '../src/adapters/ndl/pipeline';
import {
  decode,
  differences,
  findBullet,
  findDash,
  findGaps,
  findOrphans,
  inkProfile,
  isSpace,
  linesFromDetections,
  mostlyLatin,
} from '../src/adapters/ndl/pipeline';
import { looksLatin, pageFromNdlLines } from '../src/adapters/ocr';
import { defaultOptions, reflowPages } from '../src/core';

describe('検出結果から行を取り出す', () => {
  // 種類の番号は 1 始まり。2 が本文の行（line_main）、17 が見出しの行（line_title）、7 が図（block_fig）。
  const detections = (items: [label: number, score: number, box: number[], count?: number][]) => ({
    labels: items.map((i) => i[0]),
    scores: items.map((i) => i[1]),
    boxes: items.flatMap((i) => i[2]),
    counts: items.map((i) => i[3] ?? 3),
  });

  it('行だけを残し、確からしさの低いものは捨て、元の画像の大きさに直す', () => {
    const lines = linesFromDetections(
      detections([
        [2, 0.9, [100, 10, 120, 300], 2],
        [7, 0.8, [0, 0, 400, 400]],
        [2, 0.2, [200, 10, 220, 300]],
      ]),
      2,
      1000,
      1000,
    );
    expect(lines).toEqual([{ box: { x0: 200, y0: 20, x1: 240, y1: 600 }, score: 0.9, tier: 50, title: false }]);
  });

  it('同じ行が本文と見出しの両方で見つかったら 1 つにする', () => {
    const lines = linesFromDetections(
      detections([
        [17, 0.75, [100, 10, 130, 300]],
        [2, 0.55, [101, 11, 130, 301]],
      ]),
      1,
      1000,
      1000,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].score).toBe(0.75);
  });

  it('行の一部だけを拾った小さな検出は、行全体のほうに含める', () => {
    const lines = linesFromDetections(
      detections([
        [2, 0.4, [100, 10, 130, 60]],
        [2, 0.9, [100, 10, 130, 300]],
      ]),
      1,
      1000,
      1000,
    );
    expect(lines.map((l) => l.box.y1)).toEqual([300]);
  });
});

describe('認識モデルの出力を文字列にする', () => {
  it('終わりの印までを読み、確からしさの平均を返す', () => {
    const charset = ['あ', 'い', '、'];
    // 位置ごとに [終わり, あ, い, 、] の確からしさ
    const logits = [0, 9, 0, 0, 0, 0, 0, 9, 0, 0, 9, 0, 9, 0, 0, 0, 0, 9, 0, 0];
    const { text, confidence } = decode(logits, 5, 4, charset);
    expect(text).toBe('あ、い');
    expect(confidence).toBeGreaterThan(0.99);
  });

  it('1 字ごとの確からしさも返す（2 つの読み方を突き合わせるときに使う）', () => {
    // 2 字めは「あ」と「い」で迷っている
    const { chars } = decode([0, 9, 0, 0, 0, 5, 5.5, 0, 9, 0, 0, 0], 3, 4, ['あ', 'い', '、']);
    expect(chars.map((c) => c.ch)).toEqual(['あ', 'い']);
    expect(chars[0].p).toBeGreaterThan(0.99);
    expect(chars[1].p).toBeGreaterThan(0.5);
    expect(chars[1].p).toBeLessThan(0.7);
  });
});

describe('行の中の空きを見つける', () => {
  /** 縦の行。cells は 1 字ぶん（30px）ごとに、字があるかどうか。 */
  const column = (cells: boolean[]) => {
    const size = 30;
    const width = size;
    const height = cells.length * size;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    cells.forEach((filled, i) => {
      if (!filled) return;
      // 字は、枠より少し小さい黒い四角で表す
      for (let y = i * size + 3; y < (i + 1) * size - 3; y++) {
        for (let x = 3; x < size - 3; x++) data.set([20, 20, 20, 255], (y * width + x) * 4);
      }
    });
    return { data, width, height };
  };

  it('1 字ぶん以上の空きを見つける', () => {
    const { data, width, height } = column([true, true, false, true, false, false, true]);
    expect(findGaps(data, width, height, true)).toEqual([
      [57, 93],
      [117, 183],
    ]);
  });

  it('字と字のあいだの、ふつうの空きは数えない', () => {
    const { data, width, height } = column([true, true, true, true]);
    expect(findGaps(data, width, height, true)).toEqual([]);
  });

  it('字のある範囲と、字間の空きをすべて調べる', () => {
    const { data, width, height } = column([false, true, true, false, true]);
    const profile = inkProfile(data, width, height, true)!;
    expect([profile.first, profile.last, profile.thickness]).toEqual([33, 146, 30]);
    expect(profile.blanks).toEqual([
      [57, 63],
      [87, 123],
    ]);
  });

  it('地と文字の区別がつかない画像では、何も返さない', () => {
    expect(inkProfile(new Uint8ClampedArray(30 * 90 * 4).fill(200), 30, 90, true)).toBeNull();
  });
});

describe('字のあいだの空きを、空白として残すかどうか', () => {
  const T = 60;
  it('1 字ぶんに近い空きは、空白', () => {
    expect(isSpace(0.95 * T, T, 'と', 'あ', true)).toBe(true);
    expect(isSpace(1.2 * T, T, 'プ', 'ラ', false)).toBe(true);
  });

  it('半角ぶんほどの空きは、漢字に接しているときだけ空白', () => {
    expect(isSpace(0.7 * T, T, '度', '葬', true)).toBe(true);
    expect(isSpace(0.6 * T, T, 'は', '早', true)).toBe(true);
    expect(isSpace(0.75 * T, T, '年', '年', false)).toBe(true);
    // 仮名どうしの空きは、字のまわりの余白と見分けがつかない
    expect(isSpace(0.6 * T, T, 'り', 'ご', true)).toBe(false);
    expect(isSpace(0.6 * T, T, 'こ', 'の', true)).toBe(false);
  });

  it('形の小さい字や細い字の隣は、広めに空いていても空白にしない', () => {
    expect(isSpace(0.7 * T, T, '第', '一', true)).toBe(false);
    expect(isSpace(1.2 * T, T, '一', '章', true)).toBe(false);
    expect(isSpace(0.7 * T, T, '新', 'し', false)).toBe(false);
    expect(isSpace(0.7 * T, T, '切', 'っ', false)).toBe(false);
  });

  it('句読点や括弧の隣の空きは、字の一部', () => {
    expect(isSpace(1.0 * T, T, '、', '世', true)).toBe(false);
    expect(isSpace(0.8 * T, T, '礼', '(', false)).toBe(false);
  });

  it('細い線だけの字は、薄く写ると空きに見える。その字のぶんは空きに数えない', () => {
    expect(isSpace(1.07 * T, T, 'は', '一', false)).toBe(false);
    expect(isSpace(1.1 * T, T, 'サ', 'ー', false)).toBe(false);
    expect(isSpace(2.1 * T, T, '第', '一', false)).toBe(true);
  });

  it('狭い空きは、空白にしない', () => {
    expect(isSpace(0.4 * T, T, '年', '賀', false)).toBe(false);
    expect(isSpace(0, T, '一', '度', false)).toBe(false);
  });
});

describe('2 つの読み取り結果を突き合わせる', () => {
  const diff = (a: string, b: string) => differences(Array.from(a), Array.from(b));

  it('同じなら、食い違いはない', () => {
    expect(diff('吾輩は猫である', '吾輩は猫である')).toEqual([]);
  });

  it('読み違い・余分な字・足りない字の位置を返す', () => {
    expect(diff('一番獰態な種族', '一番獰悪な種族')).toEqual([{ a: [3, 4], b: [3, 4] }]);
    expect(diff('A1000の例', 'A100の例')).toHaveLength(1);
    expect(diff('A1000の例', 'A100の例')[0].b[1] - diff('A1000の例', 'A100の例')[0].b[0]).toBe(0);
    expect(diff('7日15日', '7日・15日')).toEqual([{ a: [2, 2], b: [2, 3] }]);
    expect(diff('', 'あい')).toEqual([{ a: [0, 0], b: [0, 2] }]);
  });

  it('離れた食い違いは、別々に返す', () => {
    expect(diff('第714号の入院収日', '第114号の入院初日')).toEqual([
      { a: [1, 2], b: [1, 2] },
      { a: [8, 9], b: [8, 9] },
    ]);
  });
});

describe('行頭の箇条書きの印を見つける', () => {
  const EM = 40;
  /** 濃い地の、本文の左の範囲（幅 100）。marks は、そこに描く四角（左, 上, 幅, 高さ, 明るさ）。 */
  const left = (marks: [number, number, number, number, number][]) => {
    const width = 100;
    const data = new Uint8ClampedArray(width * EM * 4).fill(10);
    for (const [x0, y0, w, h, lum] of marks) {
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) data.set([lum, lum, lum, 255], (y * width + x) * 4);
    }
    return data;
  };

  it('本文の左にある、小さく薄い点を見つける', () => {
    expect(findBullet(left([[30, 15, 12, 12, 80]]), 100, EM, 100, 190)).toBe(30);
  });

  it('何もなければ、見つからない', () => {
    expect(findBullet(left([]), 100, EM, 100, 190)).toBeNull();
  });

  it('点より大きいもの、細長いもの、2 つ以上あるものは、印とみなさない', () => {
    // 隣の段の字
    expect(findBullet(left([[20, 4, 32, 32, 200]]), 100, EM, 100, 190)).toBeNull();
    // 罫線
    expect(findBullet(left([[30, 0, 3, 40, 200]]), 100, EM, 100, 190)).toBeNull();
    expect(findBullet(left([[30, 18, 30, 3, 200]]), 100, EM, 100, 190)).toBeNull();
    expect(
      findBullet(
        left([
          [10, 15, 12, 12, 80],
          [40, 15, 12, 12, 80],
        ]),
        100,
        EM,
        100,
        190,
      ),
    ).toBeNull();
  });

  it('本文にくっついているものは、印とみなさない', () => {
    expect(findBullet(left([[84, 15, 12, 12, 80]]), 100, EM, 100, 190)).toBeNull();
  });
});

describe('行頭の「-」の印を見つける', () => {
  const EM = 40;
  const WIDTH = 400;
  /** 濃い地の 1 行。marks は、そこに描く四角（左, 上, 幅, 高さ）。字は、字の大きさの四角で表す。 */
  const dash = (marks: [number, number, number, number][]) => {
    const data = new Uint8ClampedArray(WIDTH * EM * 4).fill(10);
    for (const [x0, y0, w, h] of marks) {
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) data.set([230, 230, 230, 255], (y * WIDTH + x) * 4);
    }
    return findDash(data, WIDTH, EM, inkProfile(data, WIDTH, EM, false)!);
  };
  /** left から始まる、本文の字（字間を 6 空けた 5 字） */
  const text = (left: number): [number, number, number, number][] =>
    [0, 1, 2, 3, 4].map((i) => [left + i * 40, 5, 34, 30]);

  it('短く平たい線のあとが、半角 1 字ぶんほど空いていれば、印', () => {
    expect(dash([[4, 19, 20, 3], ...text(50)])).toBe(true);
  });

  it('字の枠いっぱいの長さの線（「一」「ー」）は、印とみなさない', () => {
    expect(dash([[4, 19, 34, 3], ...text(64)])).toBe(false);
  });

  it('線のすぐあとに字が続くとき（-5 など）は、印とみなさない', () => {
    expect(dash([[4, 19, 20, 3], ...text(30)])).toBe(false);
  });

  it('平たくないもの（点や字）は、印とみなさない', () => {
    expect(dash([[4, 14, 14, 14], ...text(50)])).toBe(false);
    expect(dash([[4, 5, 24, 30], ...text(60)])).toBe(false);
  });

  it('行の上や下に寄った線（下線や罫線）は、印とみなさない', () => {
    expect(dash([[4, 34, 20, 3], ...text(50)])).toBe(false);
  });
});

describe('次の行へ送られた句読点を探す', () => {
  // 字の大きさ（行の高さ）は 40
  const WIDTH = 800;
  const HEIGHT = 400;
  /** 濃い地の紙面。marks は、そこに描く四角（左, 上, 幅, 高さ）。 */
  const page = (marks: [number, number, number, number][]) => {
    const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(10);
    for (const [x0, y0, w, h] of marks) {
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) data.set([230, 230, 230, 255], (y * WIDTH + x) * 4);
    }
    return data;
  };
  /** 行送り 60 で並ぶ行。right は行の右端 */
  const line = (row: number, text: string, right = 760) => ({
    box: { x0: 40, y0: 40 + row * 60, x1: right, y1: 80 + row * 60 },
    text,
  });
  const lines = [line(0, '右端まで届いた一行目'), line(1, '右端まで届いた二行目'), line(2, '右端まで届いた三行目')];
  const boxes = (among: { box: { x0: number } }[]) => among.map((l) => l.box) as never;
  /** 三行目の下の、行の頭の位置にある輪（句点の形） */
  const ring: [number, number, number, number][] = [
    [44, 244, 12, 3],
    [44, 253, 12, 3],
    [44, 244, 3, 12],
    [53, 244, 3, 12],
  ];

  it('右端まで届いた行のすぐ下の、行の頭にある小さな形を見つける。輪の形なら、穴がある', () => {
    const found = findOrphans(page(ring), WIDTH, HEIGHT, lines, boxes(lines));
    expect(found).toEqual([{ ink: { x0: 44, y0: 244, x1: 56, y1: 256 }, hollow: true }]);
    // 中の詰まった形（読点）
    const solid = findOrphans(page([[44, 244, 10, 10]]), WIDTH, HEIGHT, lines, boxes(lines));
    expect(solid).toEqual([{ ink: { x0: 44, y0: 244, x1: 54, y1: 254 }, hollow: false }]);
  });

  it('何もなければ、見つからない', () => {
    expect(findOrphans(page([]), WIDTH, HEIGHT, lines, boxes(lines))).toEqual([]);
  });

  it('上の行が右端まで届いていないとき、句読点で終わっているときは、探さない', () => {
    const short = [...lines.slice(0, 2), line(2, '途中で終わる行', 400)];
    expect(findOrphans(page(ring), WIDTH, HEIGHT, short, boxes(short))).toEqual([]);
    const ended = [...lines.slice(0, 2), line(2, '右端まで届いて終わる。')];
    expect(findOrphans(page(ring), WIDTH, HEIGHT, ended, boxes(ended))).toEqual([]);
  });

  it('そこに行が見つかっているとき、字の大きさの形があるときは、句読点とみなさない', () => {
    // 次の行として読まれている
    const next = [...lines, line(3, '。', 80)];
    expect(findOrphans(page(ring), WIDTH, HEIGHT, next, boxes(next))).toEqual([]);
    // 字の大きさの形
    expect(findOrphans(page([[44, 224, 32, 32]]), WIDTH, HEIGHT, lines, boxes(lines))).toEqual([]);
    // 右へ続いている形（罫線など）
    expect(findOrphans(page([[44, 250, 400, 3]]), WIDTH, HEIGHT, lines, boxes(lines))).toEqual([]);
  });
});

describe('欧文だけの紙面かどうか', () => {
  it('読んだ行がほぼ英字なら欧文', () => {
    expect(mostlyLatin(['When a document is laid out on a page,', 'each line is broken to fit.'])).toBe(true);
    expect(mostlyLatin(['PDFから文章をコピーすると、折り返しの位置に改行が残ってしまうことが多い。'])).toBe(false);
    expect(mostlyLatin(['OK'])).toBe(false);
  });

  it('英語として読んでみて、はっきり読めた単語が大半なら欧文', () => {
    const line = (words: [string, number][]) => ({
      bbox: { x0: 0, y0: 0, x1: 100, y1: 10 },
      words: words.map(([text, confidence]) => ({ text, confidence, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } })),
    });
    const english = 'These breaks exist for the reader and carry no meaning of their own.'.split(' ');
    expect(looksLatin([line(english.map((w) => [w, 93]))])).toBe(true);
    // 和文を英語として読むと、でたらめな字が低い確からしさで並ぶ
    expect(
      looksLatin([
        line([
          ['CORRUPT', 31],
          ['HLT', 22],
          ['ZC', 40],
          ['BOTH', 85],
          ['Ri', 12],
          ['AAFC', 35],
          ['BIC', 28],
          ['RUS', 44],
        ]),
      ]),
    ).toBe(false);
  });
});

describe('文字の一覧を読む', () => {
  it('charset_train の値を 1 字ずつに分ける', () => {
    const yaml = '# @package _global_\nmodel:\n  charset_test: "ab"\n  charset_train: " !\\"\\\\あ𠮷"\n';
    expect(parseCharset(yaml)).toEqual([' ', '!', '"', '\\', 'あ', '𠮷']);
  });
});

describe('読んだ行を文章に復元する', () => {
  const SIZE = 30;
  const reflow = (lines: ReadLine[], width: number, height: number) =>
    reflowPages([pageFromNdlLines(lines, width, height)], defaultOptions, 'pdf').text;
  /** 縦の行。x は行の左端、top は書き出しの位置。 */
  const column = (text: string, x: number, top: number): ReadLine => {
    const box = { x0: x, y0: top, x1: x + SIZE, y1: top + Array.from(text).length * SIZE };
    return { box, vertical: true, score: 0.95, confidence: 1, segments: [{ box, text }] };
  };
  const row = (text: string, x: number, y: number): ReadLine => {
    const box = { x0: x, y0: y, x1: x + Array.from(text).length * SIZE, y1: y + SIZE };
    return { box, vertical: false, score: 0.95, confidence: 1, segments: [{ box, text }] };
  };

  it('縦書き：右の行から読み、折り返しをつなぎ、字下げと改行を保つ', () => {
    const lines = [
      column('文書を紙面に収めるとき、行は版面の高さ', 900, 130),
      column('に合わせて折り返される。この折り返しは読', 840, 100),
      column('み手のためのものであり、書き手が意図した', 780, 100),
      column('改行ではない。', 720, 100),
      column('段落の切れ目は、行が下端に届かずに終わ', 660, 130),
      column('っているかどうかで見分けられる。', 600, 100),
    ];
    expect(reflow(lines, 1000, 800)).toBe(
      '　文書を紙面に収めるとき、行は版面の高さに合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。\n' +
        '　段落の切れ目は、行が下端に届かずに終わっているかどうかで見分けられる。',
    );
  });

  it('縦書き：句読点のない挨拶状は行ごとに改行し、下に寄せた結びの語や、行の中の空きも保つ', () => {
    const lines = [
      column('この度葬儀に際しましては早速ご鄭重なる', 750, 210),
      column('ご弔電を賜りご芳情の程有り難くお礼申し上げます', 680, 210),
      column('お蔭をもちまして葬儀も滞りなく執り行わせて', 610, 210),
      column('頂きました', 540, 210),
      column('茲に生前のご厚誼を深謝し衷心よりお礼申し上げます', 470, 210),
      column('敬白', 400, 210 + 22 * SIZE),
      column('令和　　年　　月', 330, 240),
    ];
    expect(reflow(lines, 1000, 1200)).toBe(
      [
        'この度葬儀に際しましては早速ご鄭重なる',
        'ご弔電を賜りご芳情の程有り難くお礼申し上げます',
        'お蔭をもちまして葬儀も滞りなく執り行わせて',
        '頂きました',
        '茲に生前のご厚誼を深謝し衷心よりお礼申し上げます',
        '敬白',
        '　令和　　年　　月',
      ].join('\n'),
    );
  });

  it('縦書きの紙面にある横書きの行は、独立した段落として本文の前後に置く', () => {
    const lines = [
      row('横書きの見出し', 300, 20),
      column('本文の一行目は下端まで届いている。そして', 600, 100),
      column('二行目で終わる。', 540, 100),
      row('３２', 480, 760),
    ];
    const page = pageFromNdlLines(lines, 1000, 800);
    expect(reflowPages([page], { ...defaultOptions, stripHeaderFooter: false }, 'pdf').text).toBe(
      '横書きの見出し\n\n本文の一行目は下端まで届いている。そして二行目で終わる。\n\n３２',
    );
    // 下の余白にあるページ番号は、取り除く設定なら取り除く（本文が紙面の左端まで来ていなくても）
    expect(reflow(lines, 1000, 800)).toBe('横書きの見出し\n\n本文の一行目は下端まで届いている。そして二行目で終わる。');
  });

  it('縦書きの紙面で、余白にない横書きの数字は、ページ番号として取り除かない', () => {
    const lines = [
      row('１２', 300, 20),
      column('本文の一行目は下端まで届いている。そして', 600, 100),
      column('二行目で終わる。', 540, 100),
      // 紙面の中ほどにある数字（図の番号など）
      row('３２', 200, 400),
    ];
    expect(reflow(lines, 1000, 800)).toBe('本文の一行目は下端まで届いている。そして二行目で終わる。\n\n３２');
  });

  it('横書き：離れて並んだまとまりは、別々の文字列として渡す', () => {
    const left = { x0: 100, y0: 100, x1: 220, y1: 130 };
    const right = { x0: 600, y0: 100, x1: 720, y1: 130 };
    const line: ReadLine = {
      box: { ...left, x1: right.x1 },
      vertical: false,
      score: 0.9,
      confidence: 1,
      segments: [
        { box: left, text: 'Name' },
        { box: right, text: 'Date' },
      ],
    };
    expect(pageFromNdlLines([line], 1000, 800).runs.map((r) => [r.str, r.x])).toEqual([
      ['Name', 100],
      ['Date', 600],
    ]);
  });
});

describe('幅の狭い端末の画面を写した画像', () => {
  // 1 桁（半角 1 字）の幅が 20、行送りが 60 の画面。全角の字は 2 桁
  const COL = 20;
  const width = (text: string) => Array.from(text).reduce((n, ch) => n + (ch.charCodeAt(0) < 0x80 ? 1 : 2), 0) * COL;
  const at = (text: string, column: number, line: number): ReadLine => {
    const box = { x0: 40 + column * COL, y0: 40 + line * 60, x1: 40 + column * COL + width(text), y1: 80 + line * 60 };
    return { box, vertical: false, score: 0.9, confidence: 1, segments: [{ box, text }] };
  };
  /** 1 字だけの小さな箱。文字認識は、こういう箱を縦書きの行として返すことがある */
  const small = (text: string, x: number, y: number, size: number): ReadLine => {
    const box = { x0: x, y0: y, x1: x + size, y1: y + size };
    return { box, vertical: true, score: 0.3, confidence: 0.9, segments: [{ box, text }] };
  };
  const reflow = (lines: ReadLine[]) => reflowPages([pageFromNdlLines(lines, 900, 1000)], defaultOptions, 'ocr').text;

  const screen = [
    // 発言の頭の印（●）は、「・」と読まれる
    small('・', 42, 46, 28),
    at('変更を三つとも公開し、公開先で結果を', 2, 0),
    at('確かめました。これで、公開を待ってい', 2, 1),
    at('るものは、もうどこにも残っていません', 2, 2),
    // 行の終わりに入らなかった句点
    small('。', 82, 242, 18),
    at('確かめたこと', 2, 5),
    at('- 残したページ:', 2, 7),
    at('すべて開けます。top.html', 4, 8),
    at('だけ、試しの1回目に一時的なエラー(5', 4, 9),
    at('03)が返りましたが、続けて試すと正常', 4, 10),
    at('でした。', 4, 11),
    at('- 設定: 消したold.html', 2, 12),
    at('の行が外れています。', 4, 13),
  ];

  it('句点だけの行を前の行に付け、箇条書きの折り返しをつなぎ、発言の頭の印を取り除く', () => {
    expect(reflow(screen)).toBe(
      [
        '変更を三つとも公開し、公開先で結果を確かめました。これで、公開を待っているものは、もうどこにも残っていません。',
        '',
        '確かめたこと',
        '',
        '- 残したページ：すべて開けます。top.htmlだけ、試しの1回目に一時的なエラー（503）が返りましたが、続けて試すと正常でした。',
        '- 設定：消したold.htmlの行が外れています。',
      ].join('\n'),
    );
  });

  it('発言の頭の印が、1 行目の文の頭の字として読まれていても、取り除く', () => {
    const [, first, ...rest] = screen;
    // 印のぶん、1 行目の箱は左へ広がる
    const box = { ...first.box, x0: first.box.x0 - 2 * COL };
    const marked = { ...first, box, segments: [{ box, text: `●${first.segments[0].text}` }] };
    expect(reflow([marked, ...rest])).toBe(reflow(screen));
    // ほかの行も ● で始まっていれば、箇条書き
    const list = [at('●一つめの項目', 0, 0), at('●二つめの項目', 0, 1), at('●三つめの項目', 0, 2)];
    expect(reflow(list)).toBe('●一つめの項目\n●二つめの項目\n●三つめの項目');
  });

  it('句点が読み落とされていても、離れたところにある短い見出しを、前の段落につながない', () => {
    const lines = screen.filter((l) => l.segments[0].text !== '。');
    expect(reflow(lines).split('\n').slice(0, 3)).toEqual([
      '変更を三つとも公開し、公開先で結果を確かめました。これで、公開を待っているものは、もうどこにも残っていません',
      '',
      '確かめたこと',
    ]);
  });

  it('和文の終わりの句点が、半角のピリオドとして読まれていれば、句点に直す（あとに英数字が続くものは、そのまま）', () => {
    const lines = [
      at('設定.jsonを読み込み、値を確かめます.', 2, 0),
      at('値がなければ、既定の値を使います.', 2, 1),
      at('Node.jsは18以上です.', 2, 2),
    ];
    expect(reflow(lines)).toBe(
      '設定.jsonを読み込み、値を確かめます。値がなければ、既定の値を使います。Node.jsは18以上です。',
    );
  });

  it('箇条書きの項目の中でも、次の行の頭が前の行の残りに入るなら、意図した改行として残す', () => {
    const lines = [...screen, at('- 消したページ:', 2, 14), at('12件', 4, 15)];
    // 字下げは、全角の空白で残る
    expect(reflow(lines).split('\n').slice(-2)).toEqual(['- 消したページ：', '　12件']);
  });

  it('小さな「・」（箇条書きの印）と、ほかの行も左端から始まっているときの丸は、取り除かない', () => {
    // 箇条書きの「・」は小さい
    const bullet = [small('・', 48, 52, 14), ...screen.slice(1, 4)];
    expect(reflow(bullet)).toContain('・');
    // 丸が 2 つある（箇条書き）
    const list = [
      small('・', 42, 46, 28),
      at('一つめの項目', 2, 0),
      small('・', 42, 106, 28),
      at('二つめの項目', 2, 1),
    ];
    expect(reflow(list)).toContain('・');
  });
});
