// @vitest-environment happy-dom
/** 整形の例：入力と出力を重ね、境目を動かして見比べる。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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

  it('マウスで押した場所へ境目が動き、そのまま引ける', () => {
    show();
    const figure = screen.getByRole('figure');
    figure.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 300 }) as DOMRect;
    fireEvent.pointerDown(figure, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 50 });
    expect(slider().getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
    fireEvent.pointerUp(figure, { pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 60 });
    // 離したあとは、動かしても付いてこない
    fireEvent.pointerMove(figure, { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 60 });
    expect(slider().getAttribute('aria-valuenow')).toBe('75');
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
