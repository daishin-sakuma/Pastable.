/** 中央揃えの文章：行の長さに関係なく、改行をそのまま残す。ふつうの段落は巻き込まない。 */
import { describe, expect, it } from 'vitest';
import { defaultOptions, reflowPages } from '../src/core';
import type { Run } from '../src/core';

const SIZE = 10;
const run = (str: string, x: number, y: number): Run => ({ str, x, y, w: Array.from(str).length * SIZE, size: SIZE });
/** 版面（左 50〜右 550）の中央に置く。 */
const centered = (str: string, y: number) => run(str, 300 - (Array.from(str).length * SIZE) / 2, y);
const reflow = (runs: Run[]) => reflowPages([{ width: 600, height: 800, runs }], defaultOptions, 'pdf').text;

describe('中央揃えの文章', () => {
  it('行ごとの改行を保ち、左の空きを字下げとして扱わない', () => {
    const text = reflow([
      centered('このたびは格別のお引き立てをいただきまして誠に', 100),
      centered('ありがとうございます', 116),
      centered('今後とも変わらぬご愛顧を賜りますよう', 132),
      centered('お願い申し上げます', 148),
      centered('なお年末年始の営業日は次のとおりです', 196),
      centered('十二月二十九日から一月三日まで休業', 212),
      centered('一月四日より通常どおり', 228),
    ]);
    expect(text).toBe(
      [
        'このたびは格別のお引き立てをいただきまして誠に',
        'ありがとうございます',
        '今後とも変わらぬご愛顧を賜りますよう',
        'お願い申し上げます',
        '',
        'なお年末年始の営業日は次のとおりです',
        '十二月二十九日から一月三日まで休業',
        '一月四日より通常どおり',
      ].join('\n'),
    );
  });

  it('字下げで始まり右端の少し手前で終わる行は、中央揃えと見なさずにつなぐ', () => {
    const full = (ch: string) => ch.repeat(50);
    const text = reflow([
      // 1 行目：1 字下げ、右端の 1 字手前で終わる（中心は版面の中央と一致する）
      run('あ'.repeat(48), 60, 100),
      run(full('い'), 50, 116),
      run(full('う'), 50, 132),
      run('えええ。', 50, 148),
      run('か'.repeat(48), 60, 164),
      run(full('き'), 50, 180),
      run('くく。', 50, 196),
    ]);
    expect(text).toBe(`\u3000${'あ'.repeat(48)}${full('い')}${full('う')}えええ。\n\u3000${'か'.repeat(48)}${full('き')}くく。`);
  });
});
