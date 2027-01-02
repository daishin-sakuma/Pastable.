// @vitest-environment happy-dom
/** 出力のプレビュー：表や箇条書きを組んだ見た目で確かめる。コピーされるのは、もとの文章。 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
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
const toggle = () => screen.getByRole('switch', { name: 'Markdown preview' });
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

  it('選んだ状態を覚えておき、次に開いたときも同じ状態から始める', () => {
    render(<App />);
    fireEvent.click(toggle());
    expect(localStorage.getItem('pastable:preview')).toBe('on');
    cleanup();

    render(<App />);
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(output()).toBeNull();
    fireEvent.click(toggle());
    expect(localStorage.getItem('pastable:preview')).toBeNull();
    cleanup();

    render(<App />);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(output()).not.toBeNull();
  });

  it('コピーのために文章の表示へ戻したときは、選んだ状態を変えない', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false);
    render(<App />);
    enter(source);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    expect(localStorage.getItem('pastable:preview')).toBe('on');
  });

  it('書き出してある HTML（切のときのもの）を引き継ぐときも、食い違いを起こさずに、入れた状態にする', async () => {
    const html = renderToString(<App lang="en" />);
    expect(html).toContain('<textarea');
    localStorage.setItem('pastable:preview', 'on');
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;
    const onRecoverableError = vi.fn();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, <App lang="en" />, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[role=region]')).not.toBeNull();
    errors.mockRestore();
    act(() => root.unmount());
    container.remove();
  });

  describe('プレビューのあいだに直そうとしたとき', () => {
    // 文ごとに分けて出す（幅が足りないときに、文の切れ目で折り返すため）
    const hint = 'You can’t edit in the preview.Turn off the preview to edit.';
    const tooltip = () => screen.queryByRole('tooltip');
    const start = () => {
      render(<App />);
      enter(source);
      fireEvent.click(toggle());
      preview().focus();
    };

    it('字を打つ・消す・切り取ると、直せないことと、プレビューを切れば直せることを知らせる', () => {
      start();
      expect(tooltip()).toBeNull();
      for (const key of ['a', 'あ', ' ', 'Backspace', 'Delete', 'Enter', 'Process']) {
        // そのキーのブラウザ側の動き（消すキーで前のページへ戻る、空白でページが下へ動く）は止める
        expect(fireEvent.keyDown(preview(), { key })).toBe(false);
        expect(tooltip()?.textContent).toBe(hint);
        fireEvent.keyDown(preview(), { key: 'Escape' });
        expect(tooltip()).toBeNull();
      }
      fireEvent.cut(preview());
      expect(tooltip()?.textContent).toBe(hint);
    });

    it('選ぶ・コピーする・動かして見るためのキーでは、知らせない', () => {
      start();
      // ブラウザ側の動きも、そのまま通す
      for (const key of ['ArrowDown', 'PageDown', 'Home', 'Tab', 'Shift', 'Escape', 'F5']) {
        expect(fireEvent.keyDown(preview(), { key })).toBe(true);
      }
      expect(fireEvent.keyDown(preview(), { key: 'c', metaKey: true })).toBe(true);
      expect(fireEvent.keyDown(preview(), { key: 'a', ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(preview(), { key: 'ArrowLeft', altKey: true })).toBe(true);
      fireEvent.copy(preview());
      expect(tooltip()).toBeNull();
    });

    it('スイッチにマウスを乗せたとき・キーボードで選んだときは、何をするスイッチかの説明を出す（直せないという案内ではなく）', () => {
      const help = 'Shows tables and lists the way they’ll look.The text you copy stays the same.';
      vi.useFakeTimers();
      try {
        render(<App />);
        const label = toggle().closest('label')!;
        // 吹き出しは、行の全体ではなくスイッチに付ける（矢印がスイッチを指す）。スイッチの入・切の印は、そのまま残る
        const anchor = toggle().closest('[data-slot=tooltip-trigger]')!;
        expect(anchor.textContent).toBe('');
        expect(label.contains(anchor)).toBe(true);
        expect(toggle().dataset.state).toBe('unchecked');
        // 通り過ぎただけでは出さない。少し待ってから出す
        fireEvent.pointerMove(label, { pointerType: 'mouse' });
        act(() => void vi.advanceTimersByTime(300));
        expect(tooltip()).toBeNull();
        act(() => void vi.advanceTimersByTime(200));
        expect(tooltip()?.textContent).toBe(help);
        // スイッチから名前の上へ移っただけでは、閉じない。行から離れたら閉じる
        fireEvent.pointerLeave(anchor, { pointerType: 'mouse', relatedTarget: label });
        fireEvent.pointerMove(label, { pointerType: 'mouse' });
        expect(tooltip()?.textContent).toBe(help);
        fireEvent.pointerLeave(label, { pointerType: 'mouse' });
        expect(tooltip()).toBeNull();
        // 乗せてすぐに押したときは、あとから出さない
        fireEvent.pointerMove(label, { pointerType: 'mouse' });
        fireEvent.click(toggle());
        act(() => void vi.advanceTimersByTime(600));
        expect(tooltip()).toBeNull();
        fireEvent.click(toggle());
        fireEvent.pointerLeave(label, { pointerType: 'mouse' });
        // キーボードで選んだときは、すぐに出す。Esc で閉じる
        fireEvent.focus(toggle());
        expect(tooltip()?.textContent).toBe(help);
        fireEvent.keyDown(toggle(), { key: 'Escape' });
        expect(tooltip()).toBeNull();
        // スイッチを押すと閉じる
        fireEvent.focus(toggle());
        fireEvent.click(toggle());
        expect(tooltip()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('説明を出しているあいだに直そうとしたら、直せないという案内に替える', () => {
      start();
      fireEvent.focus(toggle());
      expect(tooltip()?.textContent).toContain('Shows tables and lists');
      fireEvent.keyDown(preview(), { key: 'a' });
      expect(tooltip()?.textContent).toBe(hint);
    });

    it('しばらくすると消える。プレビューを切っても消え、そのまま直せる', () => {
      vi.useFakeTimers();
      try {
        start();
        fireEvent.keyDown(preview(), { key: 'a' });
        act(() => void vi.advanceTimersByTime(3900));
        expect(tooltip()).not.toBeNull();
        // 続けて打つと、そこから数え直す
        fireEvent.keyDown(preview(), { key: 'b' });
        act(() => void vi.advanceTimersByTime(3900));
        expect(tooltip()).not.toBeNull();
        act(() => void vi.advanceTimersByTime(200));
        expect(tooltip()).toBeNull();

        fireEvent.keyDown(preview(), { key: 'a' });
        expect(tooltip()).not.toBeNull();
        fireEvent.click(toggle());
        expect(tooltip()).toBeNull();
        expect(output()).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('中のリンクにフォーカスがあるときの Enter（リンクを開く）では、知らせない。消すキーは、そこでも止める', () => {
      render(<App />);
      enter('[公式のページ](https://example.com/)を見る。');
      fireEvent.click(toggle());
      const link = within(preview()).getByRole('link');
      expect(fireEvent.keyDown(link, { key: 'Enter' })).toBe(true);
      expect(fireEvent.keyDown(link, { key: ' ' })).toBe(true);
      expect(tooltip()).toBeNull();
      // 前のページへ戻ってしまうと、入れた文章が失われる
      expect(fireEvent.keyDown(link, { key: 'Backspace' })).toBe(false);
      expect(tooltip()).not.toBeNull();
    });
  });

  it('日本語の画面では、切り替えの名前も日本語', () => {
    window.history.replaceState(null, '', '/ja/');
    render(<App />);
    fireEvent.click(screen.getByRole('switch', { name: 'Markdownプレビュー' }));
    expect(screen.getByRole('region', { name: '出力のプレビュー' }).textContent).toBe(
      'プレビューがここに表示されます。',
    );
  });
});
