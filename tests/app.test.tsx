// @vitest-environment happy-dom
/** 画面のスモークテスト：文章を入れると整えた結果が表示され、設定・テーマ・ライセンス表示が働く。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

const output = () => screen.getByRole('textbox', { name: 'Cleaned-up text' }) as HTMLTextAreaElement;

describe('画面', () => {
  it('サンプルを入れると、改行をつないだ文章が表示される', () => {
    render(<App />);
    expect(output().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Try a sample' }));
    const text = output().value;
    expect(text).toContain('行は版面の幅に合わせて折り返される。この折り返しは');
    expect(text.startsWith('\u3000文書を紙面に収めるとき')).toBe(true);
    expect(text).toContain('\n\u3000段落の切れ目は、行が右端に届かずに終わっているかどうかで見分けられる。');
    expect(text).toContain('each line is broken to fit the width');
    expect(text).not.toContain('- 12 -');
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /^3 paragraphs · \d+ characters · 7 line breaks joined · 1 header or page-number line removed$/,
    );
  });

  it('貼り付けた文章を整え、設定の変更をすぐ反映する', () => {
    render(<App />);
    const input = screen.getByRole('textbox', { name: 'Original text' }) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '\u3000これは一行目の文章であり、紙面の右端で折り返されてい\nる。\n\u3000次の段落である。' } });
    expect(output().value).toBe('\u3000これは一行目の文章であり、紙面の右端で折り返されている。\n\u3000次の段落である。');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep paragraph indents' }));
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されている。\n次の段落である。');
  });

  it('クリアすると空に戻る', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a sample' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(output().value).toBe('');
  });

  it('保存されたテーマに従ってダークモードになる', () => {
    localStorage.setItem('pastable:theme', 'dark');
    render(<App />);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    cleanup();
    localStorage.setItem('pastable:theme', 'light');
    render(<App />);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('ライセンスの一覧に、このアプリと使用している部品・アイコン・書体の表記が出る', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Licenses' }));
    const dialog = screen.getByRole('dialog');
    const text = dialog.textContent ?? '';
    expect(text).toContain('MIT License');
    expect(text).toContain('Permission is hereby granted, free of charge');
    for (const name of ['shadcn/ui', 'Radix UI', 'Tailwind CSS', 'Heroicons', 'Figtree', 'Zen Kaku Gothic New', 'PDF.js', 'Tesseract.js']) {
      expect(text).toContain(name);
    }
    expect(text).toContain('SIL Open Font License 1.1');
    expect(text).toContain('Copyright (c) Tailwind Labs, Inc.');
  });
});
