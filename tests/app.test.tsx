// @vitest-environment happy-dom
/** 画面のスモークテスト：文章を入れると整えた結果が表示され、設定・テーマ・言語の切り替え・ライセンス表示が働く。 */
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
    // 折り返しをつなぎ、字下げと段落を残す。ページ番号は取り除き、その前後で続いている文をつなぐ
    expect(output().value).toBe(
      [
        '\u3000本や書類の文章は、紙面の幅に合わせて行が折り返されています。この折り返しは読みやすくするためのもので、書き手が入れた改行ではありません。ところが、PDFから文章をコピーすると、行の変わり目ごとに改行や空白が入り込み、ひと続きの文章がこま切れになってしまいます。',
        '\u3000Pastableは、こうした紙面の都合による改行だけを見分けて、文章をもとのなめらかな形に戻します。段落の区切りや字下げ、空行のように、書き手が意図して入れたものは、そのまま残します。ページ番号やヘッダーのように、紙面でしか意味を持たないものは取り除きます。文がページをまたいでいても、切れ目なくつながります。',
        // 意図して入れた空行は残す。行末のハイフンで分かれた語（num-bers）は元に戻す
        '',
        'When text is set on a page, each line breaks where the column ends. Those breaks help the eye; the writer never put them there. Pastable joins the lines again, mends words split by a hyphen, and leaves out page numbers and running headers. Every paragraph, indent and blank line the writer intended stays in place.',
      ].join('\n'),
    );
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '3 paragraphs · 544 characters · 14 line breaks joined · 1 header or page-number line removed',
    );
  });

  it('貼り付けた文章を整え、設定の変更をすぐ反映する', () => {
    render(<App />);
    const input = screen.getByRole('textbox', { name: 'Original text' }) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '\u3000これは一行目の文章であり、紙面の右端で折り返されてい\nる。\n\u3000次の段落である。' } });
    expect(output().value).toBe('\u3000これは一行目の文章であり、紙面の右端で折り返されている。\n\u3000次の段落である。');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep indents' }));
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されている。\n次の段落である。');
  });

  it('クリアすると空に戻る', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a sample' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(output().value).toBe('');
  });

  it('ファイルをページのどこに重ねても、受け取る場所として示すのは「元の文章」の枠だけ', () => {
    render(<App />);
    const input = screen.getByRole('region', { name: 'Original' });
    const files = { types: ['Files'], files: [] };
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
    // 右の「整えた文章」の上に重ねる
    fireEvent.dragEnter(output(), { dataTransfer: files });
    const overlay = screen.getByTestId('drop-overlay');
    expect(input.contains(overlay)).toBe(true);
    expect(overlay.className).toContain('absolute');
    expect(overlay.className).not.toContain('fixed');
    expect(overlay.textContent).toBe('Drop to add');
    fireEvent.dragLeave(output(), { dataTransfer: files });
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
    // 文字列の選択範囲を重ねたときは出さない
    fireEvent.dragEnter(output(), { dataTransfer: { types: ['text/plain'] } });
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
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

  it('言語を日本語に切り替えると、画面の文言・ページの言語・タイトルが日本語になる', () => {
    render(<App />);
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Pastable — Clean text from PDFs and images');
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Language' }), { button: 0, ctrlKey: false, pointerType: 'mouse' });
    fireEvent.click(screen.getByRole('menuitemradio', { name: '日本語' }));
    expect(document.documentElement.lang).toBe('ja');
    expect(document.title).toBe('Pastable — PDF・画像の文章を貼り付けやすく');
    expect(localStorage.getItem('pastable:lang')).toBe('ja');
    fireEvent.click(screen.getByRole('button', { name: 'サンプルで試す' }));
    expect((screen.getByRole('textbox', { name: '整えた文章' }) as HTMLTextAreaElement).value).toContain('折り返されています。');
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /^3 段落 · \d+ 文字 · 改行を 14 か所つなぎました · ヘッダー・ページ番号を 1 行取り除きました$/,
    );
    expect(screen.getByRole('checkbox', { name: '字下げを残す' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'クリア' })).toBeTruthy();
  });

  it('前に選んだ言語で表示し、英語にも戻せる', () => {
    localStorage.setItem('pastable:lang', 'ja');
    render(<App />);
    expect(screen.getByRole('button', { name: 'ファイルを選ぶ' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ライセンス' }));
    expect(screen.getByRole('dialog').textContent).toContain('使用しているソフトウェアとフォント');
    expect(screen.getByRole('dialog').textContent).toContain('Permission is hereby granted, free of charge');
    cleanup();
    localStorage.setItem('pastable:lang', 'en');
    render(<App />);
    expect(screen.getByRole('button', { name: 'Choose files' })).toBeTruthy();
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
