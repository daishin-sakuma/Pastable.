// @vitest-environment happy-dom
/** 読み込んだファイルの行：画像は、重ねるとカーソルのそばに表示し、押すとその場に広げる。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileItem } from '../src/components/file-item';

afterEach(cleanup);

const image = { name: 'card.jpg', kind: 'image', preview: 'blob:card', info: 'Image · OCR' } as const;
const mouse = (x: number, y: number) => ({ pointerType: 'mouse', clientX: x, clientY: y });
const hover = () => screen.queryByTestId('image-hover-preview');

describe('画像の行', () => {
  it('マウスを重ねると、カーソルのそばに画像を出し、動かすとついてくる。離すと消える', () => {
    render(<ul><FileItem {...image} onRemove={() => {}} /></ul>);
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
    render(<ul><FileItem {...image} onRemove={() => {}} /></ul>);
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'card.jpg' }), mouse(window.innerWidth - 10, window.innerHeight - 10));
    expect(hover()?.style.left).toBe(`${window.innerWidth - 26}px`);
    expect(hover()?.style.top).toBe(`${window.innerHeight - 26}px`);
    expect(hover()?.style.transform).toBe('translate(-100%, -100%)');
  });

  it('指で触れたときは、カーソルのそばには出さない', () => {
    render(<ul><FileItem {...image} onRemove={() => {}} /></ul>);
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'card.jpg' }), { pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(hover()).toBeNull();
  });

  it('押すとその場に画像を広げ、もう一度押すと閉じる。広げているあいだは、カーソルのそばには出さない', () => {
    render(<ul><FileItem {...image} onRemove={() => {}} /></ul>);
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
    // 押すと起きることは名前で伝えるので、「押されている」の状態は付けない（付けると、意味が逆に伝わる）
    expect(screen.getByRole('button', { name: 'Zoom out' }).hasAttribute('aria-pressed')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();

    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('× で一覧から外せる。行を押す操作とは別に働く', () => {
    const onRemove = vi.fn();
    render(<ul><FileItem {...image} onRemove={onRemove} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Remove card.jpg' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'card.jpg' }).getAttribute('aria-expanded')).toBe('false');
  });
});

describe('画像でないファイルの行', () => {
  it('名前と種類を出すだけで、広げる操作はない', () => {
    render(<ul><FileItem name="report.pdf" kind="pdf" info="3 pages" onRemove={() => {}} /></ul>);
    expect(screen.getByText('report.pdf')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'report.pdf' })).toBeNull();
    expect(screen.getByText('3 pages')).toBeTruthy();
  });
});

describe('読み込みが済む前の行', () => {
  it('読み込んでいるあいだは、名前の下に進みぐあいを出す。済んだら、ページ数などの情報に替わる', () => {
    const { rerender } = render(
      <ul><FileItem name="scan.pdf" kind="pdf" progress={{ text: 'Recognizing text…', active: true, value: 0.4 }} onRemove={() => {}} /></ul>,
    );
    expect(screen.getByRole('status').textContent).toBe('Recognizing text…');
    expect(screen.getByRole('status').querySelector('svg')).toBeTruthy();
    // どこまで進んだかは、バーと数字で出す
    const bar = screen.getByRole('progressbar', { name: 'Recognizing text…' });
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect((bar.firstElementChild as HTMLElement).style.transform).toBe('translateX(-60%)');
    expect(screen.getByText('40%')).toBeTruthy();
    // 進みぐあいは名前の下の 1 行に収める（バーを足しても、行の高さは変わらない）
    expect(bar.parentElement?.className).toContain('h-4');
    rerender(<ul><FileItem name="scan.pdf" kind="pdf" info="2 pages · OCR" onRemove={() => {}} /></ul>);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    // 進みぐあいと同じ場所（名前の下）に出るので、行の高さは変わらない
    const info = screen.getByText('2 pages · OCR');
    expect(info.tagName).toBe('P');
    expect(info.className).toContain('h-4');
  });

  it('どこまで進んだかが分からないあいだは、数字を出さず、バーの中を帯が流れ続ける', () => {
    render(
      <ul><FileItem name="card.jpg" kind="image" preview="blob:c" progress={{ text: 'Preparing text recognition…', active: true }} onRemove={() => {}} /></ul>,
    );
    const bar = screen.getByRole('progressbar', { name: 'Preparing text recognition…' });
    expect(bar.getAttribute('aria-valuenow')).toBeNull();
    expect(bar.firstElementChild?.getAttribute('data-state')).toBe('indeterminate');
    expect(screen.queryByText(/%$/)).toBeNull();
  });

  it('順番待ちのあいだは、動く印もバーも出さない', () => {
    render(<ul><FileItem name="b.png" kind="image" preview="blob:b" progress={{ text: 'Waiting', active: false }} onRemove={() => {}} /></ul>);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Waiting').parentElement?.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    // 読み込みが済む前でも、画像は見られる
    fireEvent.click(screen.getByRole('button', { name: 'b.png' }));
    expect(screen.getByRole('img', { name: 'Original image: b.png' }).getAttribute('src')).toBe('blob:b');
  });
});

describe('読めなかったファイルの行', () => {
  it('名前の下に理由を出す。進みぐあいや情報は出さず、× で外せる', () => {
    const onRemove = vi.fn();
    render(
      <ul>
        <FileItem name="broken.pdf" kind="pdf" error="Couldn’t read this file. It may be damaged." onRemove={onRemove} />
      </ul>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Couldn’t read this file. It may be damaged.');
    expect(alert.className).toContain('text-destructive');
    expect(screen.getByRole('listitem').textContent).toBe('broken.pdf' + alert.textContent);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove broken.pdf' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
