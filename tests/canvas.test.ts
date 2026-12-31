/** 画像を描く canvas の大きさ：確保できる上限に収める。 */
import { describe, expect, it } from 'vitest';
import { fitScale, MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE, releaseCanvas } from '../src/adapters/canvas';

describe('canvas に描くときの倍率', () => {
  it('上限に収まるなら、求めた倍率のまま', () => {
    expect(fitScale(800, 600, 3)).toBe(3);
    expect(fitScale(2480, 3508, 1)).toBe(1);
  });

  it('画素の多い写真は、確保できる画素数に収まるところまで縮める', () => {
    // 4,800 万画素の写真
    const scale = fitScale(8064, 6048, 1);
    expect(scale).toBeLessThan(1);
    expect(Math.round(8064 * scale) * Math.round(6048 * scale)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.001);
    // iOS の Safari で確保できるのは 4096 × 4096 画素まで
    expect(MAX_CANVAS_PIXELS).toBeLessThan(4096 * 4096);
  });

  it('大判の PDF のページも、拡大しすぎない', () => {
    // A0（2384 × 3370pt）を 1.5 倍にすると、上限を超える
    const scale = fitScale(2384, 3370, 1.5);
    expect(scale).toBeLessThan(1.5);
    expect(2384 * scale * 3370 * scale).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
  });

  it('縦に長いスクリーンショットは、辺の長さも上限に収める', () => {
    const scale = fitScale(400, 60000, 1);
    expect(60000 * scale).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
  });

  it('使い終えた canvas は、大きさを 0 にして返す', () => {
    const canvas = { width: 4000, height: 3000 };
    releaseCanvas(canvas);
    expect(canvas).toEqual({ width: 0, height: 0 });
  });
});
