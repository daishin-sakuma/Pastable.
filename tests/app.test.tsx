// @vitest-environment happy-dom
/** 画面のスモークテスト：文章を入れると整えた結果が表示され、設定の変更が反映される。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const output = () => screen.getByRole('textbox', { name: '整えた文章' }) as HTMLTextAreaElement;

describe('画面', () => {
  it('サンプルを入れると、改行をつないだ文章が表示される', () => {
    render(<App />);
    expect(output().value).toBe('');
    fireEvent.click(screen.getByText('サンプルを入れる'));
    const text = output().value;
    expect(text).toContain('行は版面の幅に合わせて折り返される。この折り返しは');
    expect(text.startsWith('\u3000文書を紙面に収めるとき')).toBe(true);
    expect(text).toContain('\n\u3000段落の切れ目は、行が右端に届かずに終わっているかどうかで見分けられる。');
    expect(text).toContain('each line is broken to fit the width');
    expect(text).not.toContain('- 12 -');
  });

  it('貼り付けた文章を整え、設定の変更をすぐ反映する', () => {
    render(<App />);
    const input = screen.getByRole('textbox', { name: '元の文章' }) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '\u3000これは一行目の文章であり、紙面の右端で折り返されてい\nる。\n\u3000次の段落である。' } });
    expect(output().value).toBe('\u3000これは一行目の文章であり、紙面の右端で折り返されている。\n\u3000次の段落である。');
    fireEvent.click(screen.getByLabelText('段落頭の字下げを残す'));
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されている。\n次の段落である。');
  });

  it('クリアすると空に戻る', () => {
    render(<App />);
    fireEvent.click(screen.getByText('サンプルを入れる'));
    fireEvent.click(screen.getByText('クリア'));
    expect(output().value).toBe('');
  });
});
