/** 縦書き：紙面の向きの判定と、横書きと共通の処理に載せるための座標の置き換え。 */
import { describe, expect, it } from 'vitest';
import { cleanOcrLines, rotateVerticalLines, runsFromOcrLines } from '../src/adapters/ocr';
import { guessVertical } from '../src/adapters/preprocess';
import { defaultOptions, reflowPages } from '../src/core';

/** 文字の代わりに黒い四角を並べた画像を作る。cells は [左, 上] の並び、size は 1 字の大きさ。 */
function page(width: number, height: number, cells: [number, number][], size: number) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const ink = Math.round(size * 0.86);
  for (const [cx, cy] of cells) {
    for (let y = cy; y < cy + ink; y++) {
      for (let x = cx; x < cx + ink; x++) data.set([20, 20, 20, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/** 横書き：字送り 1 字ぶん、行送り 1.7 字ぶん。lengths は各行の字数。 */
const horizontal = (lengths: number[], size = 20) =>
  lengths.flatMap((n, row) => Array.from({ length: n }, (_, i): [number, number] => [60 + i * size, 60 + Math.round(row * size * 1.7)]));
/** 縦書き：右の行から左へ。 */
const vertical = (lengths: number[], size = 20, right = 520) =>
  lengths.flatMap((n, col) => Array.from({ length: n }, (_, i): [number, number] => [right - Math.round(col * size * 1.7), 60 + i * size]));

describe('縦書きかどうかの判定', () => {
  it('横書きの文章は横書き', () => {
    expect(guessVertical(page(600, 400, horizontal([22, 22, 22, 9, 22, 22, 14]), 20)).vertical).toBe(false);
  });
  it('1 行だけの横書きは横書き', () => {
    expect(guessVertical(page(600, 400, horizontal([18]), 20))).toEqual({ vertical: false, possible: false });
  });
  it('縦書きの文章は縦書き', () => {
    expect(guessVertical(page(600, 400, vertical([12, 14, 14, 7, 14, 14, 5]), 20)).vertical).toBe(true);
  });
  it('行の長さがそろわない縦書き（手紙など）も縦書き', () => {
    expect(guessVertical(page(600, 400, vertical([14, 11, 13, 12, 4, 13, 2]), 20)).vertical).toBe(true);
  });
  it('1 行だけの縦書きは縦書き', () => {
    expect(guessVertical(page(600, 400, vertical([12]), 20)).vertical).toBe(true);
  });
  it('淡い色の飾りは数えない', () => {
    const img = page(600, 400, vertical([12, 14, 14, 7, 14]), 20);
    // 行のあいだをまたぐ淡い帯（明るさ 190）
    for (let y = 150; y < 190; y++) for (let x = 40; x < 560; x++) if (img.data[(y * 600 + x) * 4] === 255) img.data.set([190, 190, 190, 255], (y * 600 + x) * 4);
    expect(guessVertical(img).vertical).toBe(true);
  });
  it('文字のない画像は横書きとして扱う', () => {
    expect(guessVertical(page(600, 400, [], 20))).toEqual({ vertical: false, possible: false });
  });
});

describe('縦書きの認識結果を横書きと同じ形に置き換える', () => {
  const SIZE = 60;
  const WIDTH = 1200;
  const HEIGHT = 1600;
  /** 縦の 1 行。x は行の左端、top は書き出しの位置。 */
  const column = (x: number, top: number, text: string, confidence = 94) => {
    const words = Array.from(text).map((ch, i) => ({
      text: ch,
      confidence,
      bbox: { x0: x, y0: top + i * SIZE, x1: x + SIZE, y1: top + (i + 1) * SIZE },
    }));
    return { bbox: { x0: x, y0: top, x1: x + SIZE, y1: top + words.length * SIZE }, words };
  };

  it('右の行から順に読み、上端の字下げと、下端に届かない行の改行を保つ', () => {
    const full = (ch: string) => ch.repeat(20);
    // 天地：上端 200、下端 1400（20 字）。右から左へ 5 行。
    const lines = [
      column(1000, 260, `${'あ'.repeat(19)}`), // 1 字下げで始まり、下端まで
      column(900, 200, full('い')),
      column(800, 200, 'うううう。'), // 下端に届かずに終わる
      column(700, 260, `${'か'.repeat(19)}`),
      column(600, 200, 'きき。'),
    ];
    const turned = rotateVerticalLines(lines, WIDTH);
    // いちばん右の行が、置き換えたあとはいちばん上に来る
    expect(turned[0].bbox).toEqual({ x0: 260, x1: 260 + 19 * SIZE, y0: WIDTH - 1060, y1: WIDTH - 1000 });
    const runs = runsFromOcrLines(cleanOcrLines(turned, HEIGHT), 1);
    const { text } = reflowPages([{ width: HEIGHT, height: WIDTH, runs, ocr: true }], defaultOptions, 'pdf');
    expect(text).toBe(`\u3000${'あ'.repeat(19)}${full('い')}うううう。\n\u3000${'か'.repeat(19)}きき。`);
  });
});
