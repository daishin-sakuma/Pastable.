// @vitest-environment happy-dom
/** 出力欄で手直しした文章の扱い、ファイルを落とす場所、保存してあった設定の読み方。 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { defaultOptions, readOptions } from '../src/core';
import type { LoadedFile } from '../src/process';

/** 読み込みを、テストの側から 1 つずつ済ませられるようにする。 */
const jobs: { name: string; finish: (text: string) => void }[] = [];

vi.mock('../src/process', async (original) => ({
  ...(await original<typeof import('../src/process')>()),
  loadFile: (file: File) =>
    new Promise<LoadedFile>((resolve) => {
      jobs.push({
        name: file.name,
        finish: (text) => resolve({ name: file.name, kind: 'text', pages: [], text, ocrPages: 0 }),
      });
    }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  jobs.length = 0;
});

const output = () => document.querySelector('textarea[aria-label="Cleaned-up text"]') as HTMLTextAreaElement;
const text = (name: string) => new File(['x'], name, { type: 'text/plain' });
const add = async (...files: File[]) => {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files } });
  });
};
const finish = (index: number, content: string) => act(async () => jobs[index].finish(content));
const edit = (value: string) => fireEvent.change(output(), { target: { value } });

describe('出力欄で手直しした文章', () => {
  it('読めないファイルの行が増えても減っても、そのまま残る', async () => {
    render(<App />);
    await add(text('a.txt'));
    await finish(0, 'First file.');
    edit('First file, fixed.');
    // 対応していない形式のファイルを足す（文章は変わらない）
    await add(new File(['x'], 'archive.zip', { type: 'application/zip' }));
    expect(output().value).toBe('First file, fixed.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove archive.zip' }));
    expect(output().value).toBe('First file, fixed.');
  });

  it('次のファイルの読み込みが済んだら、その文章を後ろに足す', async () => {
    render(<App />);
    await add(text('a.txt'), text('b.txt'));
    await finish(0, 'First file.');
    edit('First file, fixed.');
    await finish(1, 'Second file.');
    expect(output().value).toBe('First file, fixed.\n\nSecond file.');
  });

  it('もとの文章が変わったら、作り直す', async () => {
    render(<App />);
    await add(text('a.txt'), text('b.txt'));
    await finish(0, 'First file.');
    await finish(1, 'Second file.');
    edit('Something else.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.txt' }));
    expect(output().value).toBe('Second file.');
  });
});

describe('文字数などの読み上げ', () => {
  it('画面にはすぐ出し、読み上げには、変わらなくなってから知らせる', () => {
    vi.useFakeTimers();
    render(<App />);
    const input = screen.getByRole('textbox', { name: 'Original text' });
    const announced = () => document.querySelector('[aria-live="polite"]')?.textContent;
    fireEvent.change(input, { target: { value: 'Hello' } });
    expect(screen.getByTestId('stats').textContent).toContain('5 characters');
    expect(announced()).toBe('');
    act(() => void vi.advanceTimersByTime(600));
    fireEvent.change(input, { target: { value: 'Hello!' } });
    act(() => void vi.advanceTimersByTime(600));
    // 打っている途中の数は、読み上げない
    expect(announced()).toBe('');
    act(() => void vi.advanceTimersByTime(500));
    expect(announced()).toContain('6 characters');
  });
});

describe('ファイルを落とす場所', () => {
  it('道具の枠の外（ページの余白）に落としても受け取り、ブラウザにそのファイルを開かせない', async () => {
    render(<App />);
    const dataTransfer = { types: ['Files'], files: [text('a.txt')] };
    fireEvent.dragEnter(document.body, { dataTransfer });
    expect(screen.getByTestId('drop-overlay')).toBeTruthy();
    // 既定の動作（そのファイルを開く）を止めていれば、fireEvent は false を返す
    expect(fireEvent.dragOver(document.body, { dataTransfer })).toBe(false);
    let handled = true;
    await act(async () => {
      handled = !fireEvent.drop(document.body, { dataTransfer });
    });
    expect(handled).toBe(true);
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
    expect(jobs.map((job) => job.name)).toEqual(['a.txt']);
  });

  it('ドラッグを途中でやめたら、案内を消す', () => {
    render(<App />);
    const dataTransfer = { types: ['Files'], files: [] };
    // 子の要素へ移るたびに「入った」が届く。「出た」が届かないまま終わっても、案内が残らない
    fireEvent.dragEnter(document.body, { dataTransfer });
    fireEvent.dragEnter(output(), { dataTransfer });
    expect(screen.getByTestId('drop-overlay')).toBeTruthy();
    fireEvent.blur(window);
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
  });
});

describe('保存してあった設定', () => {
  it('型の合う値だけを使い、ほかは既定の値にする', () => {
    expect(readOptions(null)).toEqual(defaultOptions);
    expect(readOptions('broken')).toEqual(defaultOptions);
    expect(readOptions({ joinLines: false, cjkSpaces: 'remove', unknown: 1 })).toEqual({
      ...defaultOptions,
      joinLines: false,
      cjkSpaces: 'remove',
    });
    expect(readOptions({ joinLines: 'no', keepIndent: 0, cjkSpaces: 'invalid', wideSymbols: [] })).toEqual(defaultOptions);
  });
});
