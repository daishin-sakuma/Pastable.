// @vitest-environment happy-dom
/** アプリ本体に戻るときの動き：いちばん上まで、なめらかに戻る。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { glideDuration, glideToTop } from '../src/scroll';

/** ブラウザの描画のコマを、手で進める */
let frames: Map<number, FrameRequestCallback>;
let handle: number;
let scrollTo: ReturnType<typeof vi.fn>;
const root = () => document.documentElement;

const at = (y: number) => Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
const tick = (now: number) => {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(now);
};
const reduceMotion = (on: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: on && query.includes('prefers-reduced-motion') }));
/** 最後に指示されたスクロール位置 */
const last = () => scrollTo.mock.calls.at(-1)?.[1] as number;

beforeEach(() => {
  frames = new Map();
  handle = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++handle, callback);
    return handle;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  scrollTo = vi.fn((_x: number, y: number) => at(y));
  vi.stubGlobal('scrollTo', scrollTo);
  reduceMotion(false);
  root().style.scrollSnapType = '';
});

afterEach(() => {
  // 動いている途中のものを止める
  window.dispatchEvent(new Event('wheel'));
  vi.unstubAllGlobals();
  at(0);
});

describe('いちばん上まで、なめらかに戻る', () => {
  it('動きの長さは距離に応じて変わり、近くても 0.4 秒より長く、遠くても 1 秒まで', () => {
    expect(glideDuration(0)).toBe(400);
    expect(glideDuration(800)).toBe(640);
    expect(glideDuration(5000)).toBe(1000);
  });

  it('少しずつ動いて、いちばん上でちょうど止まる。動きはじめと止まりぎわは、ゆるやか', () => {
    at(800);
    glideToTop();
    const duration = glideDuration(800);
    const positions: number[] = [];
    for (let i = 0; i <= 10; i++) {
      tick(1000 + (duration * i) / 10);
      positions.push(last());
    }
    expect(positions[0]).toBe(800);
    expect(positions.at(-1)).toBe(0);
    // 後戻りしない
    for (let i = 1; i < positions.length; i++) expect(positions[i]).toBeLessThanOrEqual(positions[i - 1]);
    // ちょうど半分の時間で、半分の位置
    expect(positions[5]).toBe(400);
    // 最初と最後の 1 割の時間で動く量は、真ん中の 1 割よりずっと小さい
    const first = positions[0] - positions[1];
    const middle = positions[4] - positions[5];
    const final = positions[9] - positions[10];
    expect(first).toBeLessThan(middle / 5);
    expect(final).toBeLessThan(middle / 5);
    // 終わったら、もう動かさない
    expect(frames.size).toBe(0);
  });

  it('動いているあいだだけ、スクロールの吸い付きを切る', () => {
    root().style.scrollSnapType = 'y mandatory';
    at(800);
    glideToTop();
    expect(root().style.scrollSnapType).toBe('none');
    tick(0);
    tick(300);
    expect(root().style.scrollSnapType).toBe('none');
    tick(5000);
    expect(root().style.scrollSnapType).toBe('y mandatory');
  });

  it.each(['wheel', 'touchstart', 'keydown', 'pointerdown'])('途中で %s の操作があれば、そこで止める', (type) => {
    at(800);
    glideToTop();
    tick(0);
    tick(200);
    const stoppedAt = last();
    expect(stoppedAt).toBeGreaterThan(0);
    window.dispatchEvent(new Event(type));
    expect(frames.size).toBe(0);
    expect(root().style.scrollSnapType).toBe('');
    const calls = scrollTo.mock.calls.length;
    tick(5000);
    expect(scrollTo.mock.calls.length).toBe(calls);
  });

  it('動いている途中でもう一度呼ぶと、いまの位置から動かし直す（二重には動かさない）', () => {
    at(800);
    glideToTop();
    tick(0);
    tick(320);
    glideToTop();
    expect(frames.size).toBe(1);
    tick(10000);
    tick(20000);
    expect(last()).toBe(0);
    expect(root().style.scrollSnapType).toBe('');
  });

  it('動きを減らす設定のときは、動かさずに移る', () => {
    reduceMotion(true);
    at(800);
    glideToTop();
    expect(scrollTo.mock.calls).toEqual([[0, 0]]);
    expect(frames.size).toBe(0);
    expect(root().style.scrollSnapType).toBe('');
  });

  it('もういちばん上にいるときは、何もしない', () => {
    at(0);
    glideToTop();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });
});
