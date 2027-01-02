// @vitest-environment happy-dom
/** 整形の例：入力と出力を重ね、境目を動かして見比べる。 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Demo } from '../src/components/demo';
import { I18nProvider } from '../src/i18n';

afterEach(cleanup);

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
    show();
    slider().focus();
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('55');
    expect(clips()).toEqual(['inset(0 45% 0 0)', 'inset(0 0 0 55%)']);
    fireEvent.keyDown(slider(), { key: 'ArrowLeft', shiftKey: true });
    expect(slider().getAttribute('aria-valuenow')).toBe('45');
    fireEvent.keyDown(slider(), { key: 'End' });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
    // 右端まで動かすと、入力だけが見える
    expect(clips()).toEqual(['inset(0 0% 0 0)', 'inset(0 0 0 100%)']);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('100');
    fireEvent.keyDown(slider(), { key: 'Home' });
    expect(slider().getAttribute('aria-valuenow')).toBe('0');
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(slider().getAttribute('aria-valuenow')).toBe('0');
  });

  it('マウスは、押さなくても、枠に乗せるだけで境目が付いて動く', () => {
    vi.useFakeTimers();
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    const [before] = Array.from(figure.children) as HTMLElement[];
    // 乗せた直後は、離れたところにある境目を、短くなめらかに寄せる
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('5');
    expect(before.className).toContain('duration-200');
    // そのあとは、そのまま付いていく（動きを遅らせない）
    act(() => void vi.advanceTimersByTime(300));
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    expect(before.className).not.toContain('transition');
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
    // 枠から離れたら、境目は、はじめの位置（まんなか）へなめらかに戻る
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('50');
    expect(before.className).toContain('duration-500');
    expect(clips()).toEqual(['inset(0 50% 0 0)', 'inset(0 0 0 50%)']);
    vi.useRealTimers();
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

  it('押しただけでも、そこに境目を置ける。置いたあとに乗せただけなら、離れると、置いた場所へ戻る', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 50 });
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 50 });
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 60 });
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    // もう一度乗せると、また付いて動く。離れると、置いた場所へ戻る
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 50 });
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 440, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('85');
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 440, clientY: 400 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    // キーで動かした場所も、戻り先になる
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
    // そのあとマウスを乗せただけなら、離れると、指で置いた場所へ戻る
    fireEvent.pointerEnter(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
    fireEvent.pointerLeave(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 400 });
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
