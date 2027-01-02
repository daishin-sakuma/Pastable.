// @vitest-environment happy-dom
/** 整形の例：入力と出力を重ね、境目を動かして見比べる。 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Demo, forgetPlacing } from '../src/components/demo';
import { I18nProvider } from '../src/i18n';

afterEach(() => {
  cleanup();
  forgetPlacing();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = () =>
  render(
    <I18nProvider initial="en">
      <Demo />
    </I18nProvider>,
  );
const slider = () => screen.getByRole('slider', { name: 'Divider between the original and the cleaned-up text' });
/** 入力と出力の、見えている範囲。 */
const clips = () => {
  const [before, , after] = Array.from(screen.getByRole('figure').children) as HTMLElement[];
  return [before.style.clipPath, after.style.clipPath];
};
/** 境目が見えている位置（%）。行き先（aria-valuenow）を、なめらかに追いかける。 */
const shownAt = () => 100 - Number(clips()[0].match(/^inset\(0 (\S+)% 0 0\)$/)?.[1]);
/** 時計を止めて、コマを自分で進める。 */
const stopClock = () =>
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
  });
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('整形の例', () => {
  it('はじめは境目がまんなかにあり、左に入力、右に出力が見える', () => {
    show();
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
    expect(slider().getAttribute('aria-valuetext')).toBe('50%');
    expect(slider().style.left).toBe('50%');
    expect(clips()).toEqual(['inset(0 50% 0 0)', 'inset(0 0 0 50%)']);
    // つまみはロゴ
    expect(slider().querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 1024 1024');
    const figure = screen.getByRole('figure');
    expect(figure.textContent).toContain('Original');
    expect(figure.textContent).toContain('Cleaned up');
  });

  it('つまみは、← → と Home・End で動かせる。端より先へは行かない', () => {
    stopClock();
    show();
    slider().focus();
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('55');
    // 見えている境目は、なめらかに、そこへ動く
    pass(1500);
    expect(clips()).toEqual(['inset(0 45% 0 0)', 'inset(0 0 0 55%)']);
    fireEvent.keyDown(slider(), { key: 'ArrowLeft', shiftKey: true });
    expect(slider().getAttribute('aria-valuenow')).toBe('45');
    fireEvent.keyDown(slider(), { key: 'End' });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
    // 右端まで動かすと、入力だけが見える
    pass(1500);
    expect(clips()).toEqual(['inset(0 0% 0 0)', 'inset(0 0 0 100%)']);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
    fireEvent.keyDown(slider(), { key: 'Home' });
    expect(slider().getAttribute('aria-valuenow')).toBe('0');
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(slider().getAttribute('aria-valuenow')).toBe('0');
  });

  it('マウスは、押さなくても、枠に乗せるだけで境目が付いて動く。離れると、もとの位置へ戻る', () => {
    stopClock();
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('5');
    pass(1500);
    expect(shownAt()).toBe(5);
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
    pass(1500);
    expect(shownAt()).toBe(75);
    // 枠から離れたら、境目は、はじめの位置（まんなか）へ戻る
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
    pass(2000);
    expect(clips()).toEqual(['inset(0 50% 0 0)', 'inset(0 0 0 50%)']);
  });

  it('乗せたときも、離れたときも、境目は飛ばずに、なめらかに動く（動き出しはゆっくりで、行き過ぎず、ぴったり止まる）', () => {
    stopClock();
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    /** いまの位置から行き先まで、コマごとの位置を集める。 */
    const travel = (ms: number) => {
      const seen = [shownAt()];
      for (let t = 0; t < ms; t += 16) {
        pass(16);
        seen.push(shownAt());
      }
      return seen;
    };
    const steps = (seen: number[]) => seen.slice(1).map((at, i) => at - seen[i]);

    // 乗せる：まんなか（50）から、マウスのある 5 へ
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 50 });
    expect(shownAt()).toBe(50);
    const approach = travel(1200);
    // 飛ばない：はじめの 1 コマは、ほとんど動かない。どのコマも、進むのは道のりの一部だけ
    expect(Math.abs(steps(approach)[0])).toBeLessThan(1);
    expect(Math.max(...steps(approach).map(Math.abs))).toBeLessThan(45 / 4);
    // 戻らない・行き過ぎない：ずっとマウスのほうへ進み、ぴったり止まる
    expect(steps(approach).every((step) => step <= 0)).toBe(true);
    expect(Math.min(...approach)).toBe(5);
    expect(approach.at(-1)).toBe(5);
    // 0.5 秒後には、ほぼ追い付いている
    expect(approach[32] - 5).toBeLessThan(1);

    // 乗せているあいだは、マウスにぴったり付いていく（0.1 秒で、動いたぶんの 8 割より先へ）
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 50 });
    const follow = travel(600);
    expect(follow[6]).toBeGreaterThan(5 + 45 * 0.8);
    expect(follow.at(-1)).toBe(50);
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 50 });
    pass(1000);

    // 離れる：80 から、まんなかへ。乗せたときより、ゆったり戻る
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 400 });
    expect(shownAt()).toBe(80);
    const back = travel(2000);
    expect(Math.abs(steps(back)[0])).toBeLessThan(1);
    expect(steps(back).every((step) => step <= 0)).toBe(true);
    expect(back[12]).toBeGreaterThan(65);
    expect(back.at(-1)).toBe(50);
  });

  it('戻っている途中で、もう一度乗せても、速さが途切れない（その場所から、向きを変えて追いかける）', () => {
    stopClock();
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 460, clientY: 50 });
    pass(1500);
    expect(shownAt()).toBe(90);
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 460, clientY: 400 });
    pass(160);
    const midway = shownAt();
    expect(midway).toBeGreaterThan(50);
    expect(midway).toBeLessThan(90);
    // 戻っている途中で、また右のほうに乗せる
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 460, clientY: 50 });
    expect(shownAt()).toBe(midway);
    pass(16);
    // 左へ動いていた勢いが残るので、次のコマで、いきなり右へは跳ねない
    expect(Math.abs(shownAt() - midway)).toBeLessThan(2);
    pass(1500);
    expect(shownAt()).toBe(90);
  });

  it('押して引いているあいだは、遅れずに、マウスにそのまま付いていく', () => {
    stopClock();
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 50 });
    expect(shownAt()).toBe(25);
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    expect(shownAt()).toBe(75);
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    pass(500);
    expect(shownAt()).toBe(75);
  });

  it('動きを減らす設定のときは、追いかけずに、すぐに移す', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }));
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 50 });
    expect(shownAt()).toBe(5);
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 400 });
    expect(shownAt()).toBe(50);
  });

  it('マウスで押したまま引くと、枠の外へ出ても追い続ける。離した場所に、境目がとどまる', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 50 });
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
    // 枠の右の外まで引いたら、右の端で止まる
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 900, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
    // 押しているあいだは、枠から出たことになっても、追い続ける
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 900, clientY: 60 });
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('80');
    // 離したら、そこにとどまる。マウスを動かしても、枠から離れても、動かない
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('80');
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('80');
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('80');
  });

  it('一度でも自分で置いたら（押しただけでも）、それからあとは、乗せただけでは動かない。押す・引くでだけ動く', () => {
    const { unmount } = show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    const hover = (target: HTMLElement, x: number) => {
      fireEvent.pointerEnter(target, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 50 });
      fireEvent.pointerMove(target, { pointerId: 1, pointerType: 'mouse', clientX: x + 20, clientY: 50 });
    };
    const leave = (target: HTMLElement) =>
      fireEvent.pointerLeave(target, { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 400 });
    // 置く前は、乗せただけで付いて動く
    hover(figure, 400);
    expect(slider().getAttribute('aria-valuenow')).toBe('80');
    // 押して、置く
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 50 });
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    leave(figure);
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    // もう一度乗せても、動かない。離れても、動かない
    hover(figure, 400);
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    leave(figure);
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    // 押す・引くでは、動く。キーでも動く
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 340, clientY: 50 });
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 340, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('60');
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('65');
    hover(figure, 120);
    leave(figure);
    expect(slider().getAttribute('aria-valuenow')).toBe('65');

    // ページを移って、例が出し直されても、引き継ぐ（境目はまんなかに戻るが、乗せただけでは動かない）
    unmount();
    show();
    const again = screen.getByRole('figure');
    again.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    hover(again, 400);
    leave(again);
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
  });

  it('キーで動かしただけなら、乗せると付いて動き、離れると、キーで置いた場所へ戻る', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.keyDown(slider(), { key: 'End' });
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
  });

  it('指を乗せただけ・動かしただけでは、境目は動かない（マウスのときだけ付いて動く）', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 5, pointerType: 'touch', clientX: 120, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 5, pointerType: 'touch', clientX: 200, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 6, pointerType: 'pen', clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
    // 指やキーで動かした境目は、指が離れても、そのまま残る
    fireEvent.pointerDown(figure, { pointerId: 7, pointerType: 'touch', button: 0, clientX: 160, clientY: 50 });
    fireEvent.pointerUp(figure, { pointerId: 7, pointerType: 'touch', clientX: 160, clientY: 50 });
    fireEvent.pointerLeave(figure, { pointerId: 7, pointerType: 'touch', clientX: 160, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('15');
    // 指で置いたあとも、マウスを乗せただけでは動かない
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('15');
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 420, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('15');
  });

  it('指では、横になぞると動く。縦になぞっただけでは動かない（ページのスクロールを妨げない）', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerDown(figure, { pointerId: 2, pointerType: 'touch', button: 0, clientX: 240, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 2, pointerType: 'touch', clientX: 242, clientY: 90 });
    fireEvent.pointerCancel(figure, { pointerId: 2, pointerType: 'touch' });
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
    fireEvent.pointerDown(figure, { pointerId: 3, pointerType: 'touch', button: 0, clientX: 240, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 3, pointerType: 'touch', clientX: 210, clientY: 52 });
    expect(slider().getAttribute('aria-valuenow')).toBe('70');
    fireEvent.pointerUp(figure, { pointerId: 3, pointerType: 'touch', clientX: 210, clientY: 52 });
    // 軽く触れただけのときは、そこへ動く
    fireEvent.pointerDown(figure, { pointerId: 4, pointerType: 'touch', button: 0, clientX: 60, clientY: 50 });
    fireEvent.pointerUp(figure, { pointerId: 4, pointerType: 'touch', clientX: 60, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('20');
  });
});
