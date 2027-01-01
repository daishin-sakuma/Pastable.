// @vitest-environment happy-dom
/** 出力欄で手直しした文章の扱い、ファイルを落とす場所、保存してあった設定の読み方。 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { defaultOptions, readOptions, reflowText } from '../src/core';
import type { LoadedFile } from '../src/process';

/** 読み込みを、テストの側から 1 つずつ済ませられるようにする。 */
const jobs: { name: string; finish: (text: string) => void; fail: () => void }[] = [];

vi.mock('../src/process', async (original) => ({
  ...(await original<typeof import('../src/process')>()),
  loadFile: (file: File) =>
    new Promise<LoadedFile>((resolve, reject) => {
      jobs.push({
        name: file.name,
        finish: (text) => resolve({ name: file.name, kind: 'text', pages: [], text, ocrPages: 0 }),
        fail: () => reject(new Error('broken')),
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

describe('貼り付けてあった文章と、読めないファイル', () => {
  const type = (value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: 'Original text' }), { target: { value } });

  it('対応していない形式のファイルを足しても、文章も、手で直した内容も消えない', async () => {
    render(<App />);
    type('original');
    expect(output().value).toBe('original');
    edit('manual');
    await add(new File(['x'], 'archive.zip', { type: 'application/zip' }));
    expect(output().value).toBe('manual');
    fireEvent.click(screen.getByRole('button', { name: 'Remove archive.zip' }));
    expect(output().value).toBe('manual');
    expect((screen.getByRole('textbox', { name: 'Original text' }) as HTMLTextAreaElement).value).toBe('original');
  });

  it('ファイルを読めなかったら、貼り付けてあった文章に戻る', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App />);
    type('original');
    await add(text('a.txt'));
    // 読み込んでいるあいだは、ファイルの文章を待つ
    expect(output().value).toBe('');
    await act(async () => jobs[0].fail());
    expect(output().value).toBe('original');
    vi.restoreAllMocks();
  });

  it('読み込んだファイルを一覧から外すと、貼り付けてあった文章に戻る', async () => {
    render(<App />);
    type('original');
    await add(text('a.txt'));
    await finish(0, 'From the file.');
    expect(output().value).toBe('From the file.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.txt' }));
    expect(output().value).toBe('original');
  });
});

describe('クリア', () => {
  it('読み込みの途中で出力欄に書いた文章も消し、あとから届いた読み込みの結果も出さない', async () => {
    render(<App />);
    await add(text('a.txt'));
    edit('manual');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(output().value).toBe('');
    await finish(0, 'Late result.');
    expect(output().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('出力欄にだけ文章があるときも、消せる', () => {
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    edit('manual');
    expect(screen.queryByRole('button', { name: 'Sample' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(output().value).toBe('');
    expect(screen.getByRole('button', { name: 'Sample' })).toBeTruthy();
  });

  it('コピーの知らせも消す', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
    render(<App />);
    edit('manual');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByRole('status').textContent).toBe('Copied');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('コピー', () => {
  const clipboard = (writeText: () => Promise<void>) =>
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  it('できなかったときは、できなかったと知らせ、出力欄を選んでおく', async () => {
    clipboard(async () => {
      throw new Error('denied');
    });
    document.execCommand = () => false;
    render(<App />);
    edit('manual');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByRole('status').textContent).toBe('Couldn’t copy. Press ⌘C (Ctrl+C).');
    expect(output().selectionEnd - output().selectionStart).toBe('manual'.length);
  });

  it('直接書けないブラウザでも、出力欄を選んでコピーできれば、できたと知らせる', async () => {
    clipboard(async () => {
      throw new Error('denied');
    });
    document.execCommand = () => true;
    render(<App />);
    edit('manual');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByRole('status').textContent).toBe('Copied');
  });

  it('コピーしたあとで出力が変わったら、コピーできたという知らせを消す', async () => {
    clipboard(async () => {});
    render(<App />);
    edit('manual');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByRole('status').textContent).toBe('Copied');
    edit('manual, changed');
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('長い文章', () => {
  it('整形を後回しにしても、最後には入力どおりの結果になる。クリアすれば、あとから戻ってこない', async () => {
    render(<App />);
    const input = screen.getByRole('textbox', { name: 'Original text' });
    const long = Array.from({ length: 1500 }, (_, i) => `Paragraph number ${i} ends here.`).join('\n\n');
    expect(long.length).toBeGreaterThan(20000);
    await act(async () => {
      fireEvent.change(input, { target: { value: long } });
    });
    const cleaned = (text: string) => reflowText(text, defaultOptions).text;
    expect(output().value).toBe(cleaned(long));
    await act(async () => {
      fireEvent.change(input, { target: { value: `${long}\n\nOne more.` } });
    });
    expect(output().value).toBe(cleaned(`${long}\n\nOne more.`));
    expect(output().value).toContain('One more.');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    });
    expect(output().value).toBe('');
  });
});

describe('段落の数', () => {
  it('手で直したあとは、直した文章から数える', () => {
    render(<App />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Original text' }), { target: { value: 'One.\n\nTwo.' } });
    expect(screen.getByTestId('stats').textContent).toContain('2 paragraphs');
    edit('One.\n\nTwo.\n\nThree.');
    expect(screen.getByTestId('stats').textContent).toContain('3 paragraphs');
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
