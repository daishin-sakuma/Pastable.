// @vitest-environment happy-dom
/** 読み込んだファイルの行：画像は、重ねるとカーソルのそばに表示し、押すとその場に広げる。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileItem } from '../src/components/file-item';
import type { LoadedFile } from '../src/process';

afterEach(cleanup);

const image: LoadedFile = { name: 'card.jpg', kind: 'image', pages: [], ocrPages: 1, preview: 'blob:card' };
const mouse = (x: number, y: number) => ({ pointerType: 'mouse', clientX: x, clientY: y });
const hover = () => screen.queryByTestId('image-hover-preview');

describe('画像の行', () => {
  it('マウスを重ねると、カーソルのそばに画像を出し、動かすとついてくる。離すと消える', () => {
    render(<ul><FileItem file={image} onRemove={() => {}} /></ul>);
    const row = screen.getByRole('button', { name: 'card.jpg' });
    expect(hover()).toBeNull();

    fireEvent.pointerEnter(row, mouse(100, 120));
    expect(hover()?.querySelector('img')?.getAttribute('src')).toBe('blob:card');
    expect(hover()?.style.left).toBe('116px');
    expect(hover()?.style.top).toBe('136px');
    // 押す操作のじゃまをしない
    expect(hover()?.className).toContain('pointer-events-none');

    fireEvent.pointerMove(row, mouse(140, 160));
    expect(hover()?.style.left).toBe('156px');
    expect(hover()?.style.top).toBe('176px');

    fireEvent.pointerLeave(row, mouse(0, 0));
    expect(hover()).toBeNull();
  });

  it('画面の右下に寄っているときは、カーソルの左上に出す', () => {
    render(<ul><FileItem file={image} onRemove={() => {}} /></ul>);
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'card.jpg' }), mouse(window.innerWidth - 10, window.innerHeight - 10));
    expect(hover()?.style.left).toBe(`${window.innerWidth - 26}px`);
    expect(hover()?.style.top).toBe(`${window.innerHeight - 26}px`);
    expect(hover()?.style.transform).toBe('translate(-100%, -100%)');
  });

  it('指で触れたときは、カーソルのそばには出さない', () => {
    render(<ul><FileItem file={image} onRemove={() => {}} /></ul>);
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'card.jpg' }), { pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(hover()).toBeNull();
  });

  it('押すとその場に画像を広げ、もう一度押すと閉じる。広げているあいだは、カーソルのそばには出さない', () => {
    render(<ul><FileItem file={image} onRemove={() => {}} /></ul>);
    const row = screen.getByRole('button', { name: 'card.jpg' });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('img')).toBeNull();

    fireEvent.pointerEnter(row, mouse(100, 120));
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(hover()).toBeNull();
    const shown = screen.getByRole('img', { name: 'Original image: card.jpg' });
    expect(shown.getAttribute('src')).toBe('blob:card');
    expect(document.getElementById(row.getAttribute('aria-controls') ?? '')?.contains(shown)).toBe(true);
    fireEvent.pointerMove(row, mouse(110, 120));
    expect(hover()).toBeNull();

    // 画像を押すと拡大し、もう一度押すと戻る
    const zoom = screen.getByRole('button', { name: 'Zoom in' });
    fireEvent.click(zoom);
    expect(screen.getByRole('button', { name: 'Zoom out' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();

    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('× で一覧から外せる。行を押す操作とは別に働く', () => {
    const onRemove = vi.fn();
    render(<ul><FileItem file={image} onRemove={onRemove} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Remove card.jpg' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'card.jpg' }).getAttribute('aria-expanded')).toBe('false');
  });
});

describe('画像でないファイルの行', () => {
  it('名前と種類を出すだけで、広げる操作はない', () => {
    const pdf: LoadedFile = { name: 'report.pdf', kind: 'pdf', pages: [], ocrPages: 0 };
    render(<ul><FileItem file={pdf} onRemove={() => {}} /></ul>);
    expect(screen.getByText('report.pdf')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'report.pdf' })).toBeNull();
    expect(screen.getByText('0 pages')).toBeTruthy();
  });
});
