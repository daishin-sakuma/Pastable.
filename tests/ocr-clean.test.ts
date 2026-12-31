/** 文字認識まわりの後始末：飾りの読み違いの除去、白抜き文字の前処理、読み違いやすい記号の補正。 */
import { describe, expect, it } from 'vitest';
import { cleanOcrLines, mergeRegionLines, runsFromOcrLines } from '../src/adapters/ocr';
import { invertDarkRegions } from '../src/adapters/preprocess';
import { defaultOptions, reflowPages } from '../src/core';
import { fixOcrText, widenSymbols } from '../src/core/reflow';

const WIDTH = 2400;
const SIZE = 80;

/** [文字列, 確からしさ, 左端] の並びから、認識結果の 1 行を作る。幅は文字数 × 文字サイズ。 */
function line(y: number, words: [string, number, number][], size = SIZE) {
  const items = words.map(([text, confidence, x0]) => ({
    text,
    confidence,
    bbox: { x0, y0: y, x1: x0 + Array.from(text).length * size, y1: y + size },
  }));
  return {
    bbox: {
      x0: Math.min(...items.map((w) => w.bbox.x0)),
      y0: y,
      x1: Math.max(...items.map((w) => w.bbox.x1)),
      y1: y + size,
    },
    words: items,
  };
}

const text = (lines: { words: { text: string }[] }[]) => lines.map((l) => l.words.map((w) => w.text).join(''));

describe('飾りの読み違いを取り除く', () => {
  it('本文から離れた、確からしさの低い短い断片を取り除く', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['春の', 95, 600],
          ['お便り', 93, 760],
          ['リリ', 23, 2100],
        ]),
        line(220, [
          ['|', 79, 300],
          ['包', 0, 380],
          ['ご案内', 96, 800],
          ['47', 73, 1500],
          ['ア', 69, 1660],
          ['/', 20, 1740],
        ]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['春のお便り', 'ご案内']);
    // 行の幅も、残った単語から測り直す
    expect(cleaned[0].bbox.x1).toBe(760 + 3 * SIZE);
    expect(cleaned[1].bbox.x0).toBe(800);
  });

  it('罫線や模様だけを読んだ行は、行ごと取り除く', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['誠に', 2, 300],
          ['証', 0, 470],
          ['ーー', 28, 600],
          ['EE', 0, 800],
        ]),
        line(220, [['セー', 0, 1100]]),
        line(340, [
          ['|', 56, 400],
          ['—', 90, 1200],
        ]),
        line(460, [['お知らせ', 94, 900]]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['お知らせ']);
  });

  it('確からしさが低くても、本文とつながっている文字は残す', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['寒', 0, 800],
          ['中', 96, 960],
          ['見', 96, 1120],
          ['舞い', 90, 1280],
        ]),
        line(220, [
          ['ー', 26, 800],
          ['2', 26, 880],
          ['月', 95, 960],
          ['節分まで', 90, 1040],
        ]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['寒中見舞い', 'ー2月節分まで']);
  });

  it('先頭の字の確からしさが極端に低くても、半分以上の字がはっきり読めていれば残す', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['寒中', 0, 800],
          ['見', 96, 1040],
          ['舞い', 90, 1200],
        ]),
        line(220, [['お知らせする文章です', 94, 600]]),
        line(340, [
          ['庄是', 0, 800],
          ['時', 70, 1000],
          ['拓', 20, 1100],
        ]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['寒中見舞い', 'お知らせする文章です']);
  });

  it('字間を広くとった見出しは、1 字ずつに分けずにまとめて判定する', () => {
    const spaced = line(100, [
      ['お', 20, 400],
      ['知', 95, 640],
      ['ら', 96, 880],
      ['せ', 94, 1120],
      ['|', 30, 2000],
    ]);
    expect(text(cleanOcrLines([spaced, line(300, [['本文の行がここに続きます', 95, 500]])], WIDTH))).toEqual([
      'お知らせ',
      '本文の行がここに続きます',
    ]);
  });

  it('画像の端にかかった模様と、行頭に来ない句読点を外す', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['と', 6, 3],
          ['。', 78, 90],
          ['お', 95, 200],
          ['願い', 92, 290],
          ['」', 0, 470],
        ]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['お願い']);
  });

  it('全体に不鮮明な画像では、確からしさが低い行も捨てない', () => {
    const cleaned = cleanOcrLines(
      [
        line(100, [
          ['これは', 58, 300],
          ['古い', 52, 560],
          ['写しです', 55, 740],
        ]),
        line(220, [
          ['読みにくい', 50, 300],
          ['文字', 57, 720],
        ]),
        line(340, [['以上', 54, 300]]),
      ],
      WIDTH,
    );
    expect(text(cleaned)).toEqual(['これは古い写しです', '読みにくい文字', '以上']);
  });

  it('中央揃えの案内文は、行ごとの改行を保ち、字下げを付けない', () => {
    const centered = (y: number, str: string, size = SIZE) => {
      const width = Array.from(str).length * size;
      return line(y, [[str, 95, 1200 - width / 2]], size);
    };
    const lines = [
      centered(200, '春の集いのご案内', 130),
      line(520, [
        ['|', 40, 300],
        ['日時と場所について', 94, 840],
        ['」', 0, 1640],
      ]),
      centered(660, 'お知らせする文章'),
      line(800, [
        ['四月から五月中旬までに開きます', 93, 600],
        ['タ', 33, 2317],
      ]),
      centered(1200, '参加を希望される方は'),
      centered(1340, '月末までに'),
      centered(1480, '事務局へお申し込みください'),
    ];
    const page = { width: WIDTH, height: 2400, runs: runsFromOcrLines(cleanOcrLines(lines, WIDTH), 1), ocr: true };
    expect(reflowPages([page], defaultOptions, 'pdf').text).toBe(
      [
        '春の集いのご案内',
        '',
        '日時と場所について',
        'お知らせする文章',
        '四月から五月中旬までに開きます',
        '',
        '参加を希望される方は',
        '月末までに',
        '事務局へお申し込みください',
      ].join('\n'),
    );
  });
});

describe('白抜きの帯を認識し直した結果を組み入れる', () => {
  const region = { x0: 700, y0: 500, x1: 1700, y1: 740 };
  /** 切り出して認識した結果。単語の枠は帯いっぱいに広がっている。 */
  const band = (words: [string, number][]) => {
    const items = words.map(([str, confidence], i) => ({
      text: str,
      confidence,
      bbox: { x0: i === 0 ? 702 : 760 + i * 10, y0: 500, x1: i === words.length - 1 ? 1700 : 1650, y1: 740 },
    }));
    return [{ bbox: { x0: 700, y0: 500, x1: 1700, y1: 740 }, words: items }];
  };

  it('帯の中の文字を置き換え、位置は全体の認識結果から取る。縁取りを読んだ記号は外す', () => {
    const full = [
      line(100, [['上の行です', 95, 900]]),
      // 帯の左右の飾りと、確からしさの低い見出し
      line(
        570,
        [
          ['[|', 72, 500],
          ['寒', 0, 870],
          ['中', 40, 1000],
          ['見舞い', 60, 1130],
          ['」', 0, 1720],
        ],
        100,
      ),
      line(900, [['下の行です', 95, 900]]),
    ];
    const merged = mergeRegionLines(
      full,
      region,
      band([
        ['[', 83],
        ['寒中', 88],
        ['見', 96],
        ['舞い', 92],
        ['|', 73],
      ]),
    );
    const heading = merged.find((l) => l.words.some((w) => w.text.includes('寒')))!;
    expect(heading.words.map((w) => w.text)).toEqual(['寒中見舞い']);
    expect(heading.bbox).toEqual({ x0: 870, y0: 570, x1: 1430, y1: 670 });
    expect(heading.words[0].confidence).toBeCloseTo(91.2, 1);
    // 帯の外の単語（飾りを読んだもの）は元の行に残り、あとの掃除で取り除かれる
    expect(text(cleanOcrLines(merged, WIDTH)).sort()).toEqual(['上の行です', '下の行です', '寒中見舞い'].sort());
  });

  it('全体の認識のほうがよく読めていれば、そのままにする', () => {
    const full = [
      line(
        570,
        [
          ['喪中', 90, 870],
          ['はがき', 95, 1070],
        ],
        100,
      ),
    ];
    expect(
      mergeRegionLines(
        full,
        region,
        band([
          ['「', 52],
          ['喪中', 60],
          ['は', 80],
          ['が', 80],
          ['き', 80],
        ]),
      ),
    ).toBe(full);
  });

  it('全体の認識で見つからなかった帯の文字も、帯の内側に収めて加える', () => {
    const full = [line(100, [['上の行です', 95, 900]])];
    const merged = mergeRegionLines(
      full,
      region,
      band([
        ['寒中', 88],
        ['見', 96],
        ['舞い', 92],
      ]),
    );
    expect(merged).toHaveLength(2);
    expect(merged[1].words.map((w) => w.text)).toEqual(['寒中見舞い']);
    expect(merged[1].bbox).toEqual({ x0: 736, y0: 560, x1: 1664, y1: 680 });
  });

  it('帯から何も読めなければ、そのままにする', () => {
    const full = [line(100, [['上の行です', 95, 900]])];
    expect(mergeRegionLines(full, region, band([['|', 40]]))).toBe(full);
  });
});

describe('読み違いやすい記号を直す', () => {
  it('数字のあいだや行頭の「ー」「一」「へ」を、範囲の「〜」に直す', () => {
    expect(fixOcrText('11月へ12月中旬まで使用します')).toBe('11月〜12月中旬まで使用します');
    expect(fixOcrText('11月一12月中旬まで')).toBe('11月〜12月中旬まで');
    expect(fixOcrText('ー2月節分まで使用')).toBe('〜2月節分まで使用');
    expect(fixOcrText('9時ー17時')).toBe('9時〜17時');
    expect(fixOcrText('10ー20名')).toBe('10〜20名');
  });

  it('ふつうの文章は変えない', () => {
    for (const s of ['東京へ3日間行く', '5月へ延期する', 'サーバー2台', '第一に、3つある', '2024年へ5回']) {
      expect(fixOcrText(s)).toBe(s);
    }
  });

  it('波ダッシュは 1 種類にそろえる', () => {
    expect(fixOcrText('11月\uff5e12月')).toBe('11月\u301c12月');
  });
});

describe('和文の括弧や記号を全角にする', () => {
  it('括弧・コロン・感嘆符・疑問符・波ダッシュを全角にし、前後の半角スペースを取る', () => {
    expect(widenSymbols('年賀状を欠礼(出さない)ことをお知らせする文章')).toBe(
      '年賀状を欠礼（出さない）ことをお知らせする文章',
    );
    expect(widenSymbols('根拠: 医科診療報酬点数表の留意事項通知A101 (13) ~ (15)。')).toBe(
      '根拠：医科診療報酬点数表の留意事項通知A101（13）〜（15）。',
    );
    expect(widenSymbols('本当ですか? はい、本当です!')).toBe('本当ですか？ はい、本当です！');
  });

  it('対になった引用符は、開きと閉じに分ける', () => {
    expect(widenSymbols('"別に厚生労働大臣が指定する期間において算定する。"')).toBe(
      '“別に厚生労働大臣が指定する期間において算定する。”',
    );
    // 対になっていなければ、そのまま
    expect(widenSymbols('画面の大きさは27"です')).toBe('画面の大きさは27"です');
  });

  it('時刻や比のコロン、英字に続く英数字だけの括弧は、そのままにする', () => {
    expect(widenSymbols('受付は10:30から、比は3:2です')).toBe('受付は10:30から、比は3:2です');
    expect(widenSymbols('関数f(x)の値を求める')).toBe('関数f(x)の値を求める');
    expect(widenSymbols('関数f(x, y)の値を求める')).toBe('関数f(x, y)の値を求める');
    // 英語の語句を補う括弧は、英字に続いていても全角にする
    expect(widenSymbols('画像から文字を読み取る技術は、OCR(Optical Character Recognition)と呼ばれています')).toBe(
      '画像から文字を読み取る技術は、OCR（Optical Character Recognition）と呼ばれています',
    );
  });

  it('URL と、~ で始まるパスは、そのままにする', () => {
    expect(widenSymbols('詳しくはhttps://example.com/~user/index.html?a=1をご覧ください')).toBe(
      '詳しくはhttps://example.com/~user/index.html?a=1をご覧ください',
    );
    expect(widenSymbols('百科事典の項目https://ja.wikipedia.org/wiki/Foo_(bar)を参照する')).toBe(
      '百科事典の項目https://ja.wikipedia.org/wiki/Foo_(bar)を参照する',
    );
    // URL を囲む括弧と、文の区切りは、URL に含めない
    expect(widenSymbols('公式のページ(https://example.com/a)を見てください')).toBe(
      '公式のページ（https://example.com/a）を見てください',
    );
    expect(widenSymbols('設定のファイルは ~/.config/app に置かれます')).toBe('設定のファイルは ~/.config/app に置かれます');
    // 範囲を表す ~ は、これまでどおり全角にする
    expect(widenSymbols('期間は10月~12月、場所は東京です')).toBe('期間は10月〜12月、場所は東京です');
  });

  it('欧文の文章は変えない', () => {
    const s = 'See the note (page 3): it says "keep going".';
    expect(widenSymbols(s)).toBe(s);
  });
});

describe('白抜き文字の前処理', () => {
  /** 明るさだけを指定して画像を作る。 */
  function image(width: number, height: number, paint: (x: number, y: number) => number) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = paint(x, y);
        data.set([v, v, v, 255], (y * width + x) * 4);
      }
    }
    return { data, width, height };
  }
  const at = (img: { data: Uint8ClampedArray; width: number }, x: number, y: number) =>
    img.data[(y * img.width + x) * 4];
  /** 縦線を並べた、文字の代わりの模様 */
  const strokes = (x: number, y: number, x0: number, x1: number, y0: number, y1: number) =>
    x >= x0 && x < x1 && y >= y0 && y < y1 && Math.floor((x - x0) / 6) % 3 === 0;

  it('濃い帯に白抜きの文字を、白地に黒い文字へ直す', () => {
    const img = image(800, 600, (x, y) => {
      // 上：濃い帯に白抜き　下：白地に黒い文字
      if (x >= 200 && x < 600 && y >= 100 && y < 220) return strokes(x, y, 260, 540, 130, 190) ? 250 : 110;
      return strokes(x, y, 150, 650, 380, 420) ? 40 : 240;
    });
    const regions = invertDarkRegions(img);
    expect(regions).toHaveLength(1);
    expect(at(img, 230, 160)).toBeGreaterThan(240); // 帯の地が白く
    expect(at(img, 262, 160)).toBeLessThan(15); // 白抜きの線が黒く
    expect(at(img, 152, 400)).toBe(40); // 下の文字はそのまま
    expect(at(img, 50, 50)).toBe(240);
  });

  it('白地に黒い文字だけの画像は変えない', () => {
    const img = image(800, 600, (x, y) =>
      strokes(x, y, 100, 700, 100, 140) || strokes(x, y, 100, 700, 180, 220) ? 30 : 245,
    );
    const before = img.data.slice();
    expect(invertDarkRegions(img)).toHaveLength(0);
    expect(img.data).toEqual(before);
  });

  it('全体が濃い地に明るい文字の画像は、全体を直す', () => {
    const img = image(800, 600, (x, y) =>
      strokes(x, y, 100, 700, 100, 160) || strokes(x, y, 100, 700, 300, 360) ? 235 : 30,
    );
    expect(invertDarkRegions(img)).toHaveLength(1);
    expect(at(img, 20, 20)).toBeGreaterThan(240);
    expect(at(img, 100, 130)).toBeLessThan(15);
  });
});
