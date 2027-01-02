// @vitest-environment happy-dom
/** 出力のプレビュー：表や箇条書きを組んだ見た目で確かめる。コピーされるのは、もとの文章。 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const output = () => document.querySelector('textarea[aria-label="Cleaned-up text"]') as HTMLTextAreaElement | null;
const enter = (value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Original text' }), { target: { value } });
const toggle = () => screen.getByRole('switch', { name: 'Preview' });
const preview = () => screen.getByRole('region', { name: 'Preview of the cleaned-up text' });

const source = [
  '# 確かめたこと',
  '',
  '| 変更 | 結果 |',
  '| --- | --- |',
  '| 削除 | **10件**すべて |',
  '',
  '- 残したページ：すべて開けます。',
  '- 設定：`old.html`の行が外れています。',
].join('\n');

describe('出力のプレビュー', () => {
  it('はじめは切ってあり、出力は、そのまま直せる文章として出る', () => {
    render(<App />);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(output()).not.toBeNull();
    expect(screen.queryByRole('region', { name: 'Preview of the cleaned-up text' })).toBeNull();
  });

  it('入れると、表・見出し・箇条書きを組んだ見た目で出す。切ると、もとの文章に戻る', () => {
    render(<App />);
    enter(source);
    const before = output()!.value;
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(output()).toBeNull();

    const view = within(preview());
    // 見出しは、枠の見出し（h2）の下に入る
    expect(view.getByRole('heading', { level: 3 }).textContent).toBe('確かめたこと');
    expect(view.getAllByRole('columnheader').map((e) => e.textContent)).toEqual(['変更', '結果']);
    expect(view.getAllByRole('cell').map((e) => e.textContent)).toEqual(['削除', '10件すべて']);
    expect(preview().querySelector('td strong')?.textContent).toBe('10件');
    expect(view.getAllByRole('listitem').map((e) => e.textContent)).toEqual([
      '残したページ：すべて開けます。',
      '設定：old.htmlの行が外れています。',
    ]);
    expect(preview().querySelector('li code')?.textContent).toBe('old.html');
    // 記号は、組んだ見た目には出ない
    expect(preview().textContent).not.toContain('|');
    expect(preview().textContent).not.toContain('**');

    fireEvent.click(toggle());
    expect(output()!.value).toBe(before);
  });

  it('プレビューのあいだも、コピーされるのは、もとの文章', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    enter(source);
    const text = output()!.value;
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
    expect(writeText).toHaveBeenCalledWith(text);
    expect(text).toContain('| --- | --- |');
    // コピーしても、プレビューのまま
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('出力欄で直した文章も、プレビューに出る。プレビューを切っても、直した内容は残る', () => {
    render(<App />);
    enter('もとの文章');
    fireEvent.change(output()!, { target: { value: '- 直した項目' } });
    fireEvent.click(toggle());
    expect(within(preview()).getByRole('listitem').textContent).toBe('直した項目');
    fireEvent.click(toggle());
    expect(output()!.value).toBe('- 直した項目');
  });

  it('段落の中の改行と行頭の空白は、そのまま出す。HTML のタグは、文字として出す', () => {
    render(<App />);
    enter('一行目。\n\n<img src=x onerror=alert(1)>の行。');
    fireEvent.change(output()!, { target: { value: '\u3000一行目\n二行目\n\n<img src=x onerror=alert(1)>' } });
    fireEvent.click(toggle());
    const paragraphs = Array.from(preview().querySelectorAll('p')).map((p) => p.textContent);
    expect(paragraphs).toEqual(['\u3000一行目\n二行目', '<img src=x onerror=alert(1)>']);
    expect(preview().querySelector('img')).toBeNull();
  });

  it('出力が空のときは、案内を出す', () => {
    render(<App />);
    fireEvent.click(toggle());
    expect(preview().textContent).toBe('The preview appears here.');
  });

  it('クリップボードに書けないブラウザでは、文章の表示に戻して、出力欄を選ぶ', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false);
    render(<App />);
    enter(source);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Couldn’t copy'));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(output()).not.toBeNull();
  });

  it('日本語の画面では、切り替えの名前も日本語', () => {
    window.history.replaceState(null, '', '/ja/');
    render(<App />);
    fireEvent.click(screen.getByRole('switch', { name: 'プレビュー' }));
    expect(screen.getByRole('region', { name: '出力のプレビュー' }).textContent).toBe(
      'プレビューがここに表示されます。',
    );
  });
});
