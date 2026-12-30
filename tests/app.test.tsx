// @vitest-environment happy-dom
/** 画面のスモークテスト：文章を入れると整えた結果が表示され、設定・テーマ・言語の切り替え・ライセンス表示が働く。 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

/** 右上のボタンから設定を開く。 */
const openMenu = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const closeMenu = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

/** 横に並んだ切り替えの、選択肢と選ばれているかどうか。 */
const choices = (name: string) =>
  within(screen.getByRole('tablist', { name }))
    .getAllByRole('tab')
    .map((e) => [e.textContent, e.getAttribute('aria-selected')]);

const output = () => document.querySelector('textarea[aria-label="Cleaned-up text"]') as HTMLTextAreaElement;

describe('画面', () => {
  it('サンプルを入れると、改行をつないだ文章が表示される', () => {
    render(<App />);
    expect(output().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Sample' }));
    // 折り返しをつなぎ、字下げと段落を残す。ページ番号は取り除き、その前後で続いている文をつなぐ
    expect(output().value).toBe(
      [
        '\u3000PDFの文章をコピーするとき、紙面の都合で挿入された行の折り返しが「改行」として解釈されてしまうことがあります。そのため、ただ行が変わっただけなのに改行や空白が入り込み、ひと続きの文章がこま切れになってしまいます。',
        '\u3000Pastableは、こうした紙面の都合による改行を見分けて、文章をもとのなめらかな形に戻します。ページ番号やヘッダーのように、PDF上でしか意味を持たないものも取り除くことができます。',
        // 意図して入れた空行は残す。行末のハイフンで分かれた語（in-tended）は元に戻す
        '',
        'When text is set on a page, each line breaks where the column ends. Those breaks help the eye; the writer never put them there. Pastable joins the lines again, mends words split by a hyphen, and leaves out page numbers and running headers. Every paragraph, indent and blank line the writer intended stays in place.',
      ].join('\n'),
    );
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '3 paragraphs · 458 characters · 13 line breaks joined · 1 header or page-number line removed',
    );
  });

  it('貼り付けた文章を整え、設定の変更をすぐ反映する', () => {
    render(<App />);
    const input = screen.getByRole('textbox', { name: 'Original text' }) as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: '\u3000これは一行目の文章であり、紙面の右端で折り返されてい\nる。\n\u3000次の段落である。' },
    });
    expect(output().value).toBe(
      '\u3000これは一行目の文章であり、紙面の右端で折り返されている。\n\u3000次の段落である。',
    );
    // 設定は右上のボタンから開く。変えても閉じず、続けて変えられる
    expect(screen.queryByRole('switch')).toBeNull();
    openMenu('Settings');
    const indent = () => screen.getByRole('switch', { name: 'Keep indents' });
    expect(indent().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(indent());
    expect(indent().getAttribute('aria-checked')).toBe('false');
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されている。\n次の段落である。');
    // 入・切のものはスイッチ、いくつかから選ぶものは横に並んだ切り替え
    const cleanup = screen.getByRole('group', { name: 'Cleanup' });
    expect(
      within(cleanup)
        .getAllByRole('switch')
        .map((e) => e.getAttribute('aria-labelledby') ?? document.querySelector(`label[for="${e.id}"]`)?.textContent),
    ).toEqual([
      'Join wrapped lines',
      'Keep indents',
      'Keep blank lines',
      'Remove headers and page numbers',
      'Rejoin words split across lines',
      'Full-width symbols in scanned Japanese',
    ]);
    // 折り返しをつながない設定にすると、行ごとの改行がそのまま残る
    const join = () => screen.getByRole('switch', { name: 'Join wrapped lines' });
    expect(join().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(join());
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されてい\nる。\n次の段落である。');
    fireEvent.click(join());
    expect(output().value).toBe('これは一行目の文章であり、紙面の右端で折り返されている。\n次の段落である。');
    expect(choices('Spaces between Japanese characters')).toEqual([
      ['Auto', 'true'],
      ['Remove', 'false'],
      ['Keep', 'false'],
    ]);
    expect(cleanup.textContent).toContain('Removes only spaces left by page layout.');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Keep' }));
    expect(choices('Spaces between Japanese characters')[2]).toEqual(['Keep', 'true']);
    expect(cleanup.textContent).toContain('Leaves every space as it is.');
    // 選ばれているものをもう一度押しても、選択は外れない
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Keep' }));
    expect(choices('Spaces between Japanese characters')[2]).toEqual(['Keep', 'true']);
    expect(JSON.parse(localStorage.getItem('pastable:options') ?? '{}')).toMatchObject({
      keepIndent: false,
      cjkSpaces: 'keep',
    });
  });

  it('クリアすると空に戻る', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sample' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(output().value).toBe('');
  });

  it('コピーしてもボタンの文字は変わらず、アイコンだけが入れ替わる', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    const button = screen.getByRole('button', { name: 'Copy' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Original text' }), { target: { value: 'Hello' } });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('data-copied')).toBe('true'));
    expect(writeText).toHaveBeenCalledWith('Hello');
    // 幅が変わらないように、文字は「Copy」のまま。コピーできたことは、ボタンの左に言葉で出す
    expect(button.textContent).toBe('Copy');
    expect(screen.getByRole('status').textContent).toBe('Copied');
  });

  it('ファイルをページのどこに重ねても、受け取る場所として示すのは「入力」の枠だけ', () => {
    render(<App />);
    const input = screen.getByRole('region', { name: 'Original' });
    const files = { types: ['Files'], files: [] };
    expect(screen.queryByTestId('drop-overlay')).toBeNull();
    // 右の「出力」の上に重ねる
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

  it('設定のいちばん上の行に、package.json と同じバージョン番号が出る', () => {
    // テストはリポジトリの最上位で実行される
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    // X.Y.Z の形で、各桁は 0 埋めしない
    expect(version).toMatch(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
    render(<App />);
    openMenu('Settings');
    const panel = screen.getByRole('dialog', { name: 'Settings' });
    expect(within(panel).getByText(`ver. ${version}`)).toBeTruthy();
  });

  it('右上のボタンは設定の 1 つだけで、言語・テーマ・ライセンスもその中にある', () => {
    render(<App />);
    const buttons = Array.from(document.querySelectorAll('header button')).map((b) => b.getAttribute('aria-label'));
    expect(buttons).toEqual(['Settings']);
    expect(document.querySelector('footer')).toBeNull();
    openMenu('Settings');
    const display = screen.getByRole('group', { name: 'Display' });
    expect(
      within(display)
        .getAllByRole('tablist')
        .map((g) =>
          within(g)
            .getAllByRole('tab')
            .map((e) => e.textContent),
        ),
    ).toEqual([
      ['English', '日本語'],
      ['Light', 'Dark', 'System'],
    ]);
    expect(choices('Language')[0]).toEqual(['English', 'true']);
    expect(choices('Theme')[2]).toEqual(['System', 'true']);
    expect(screen.getByRole('button', { name: 'Licenses' })).toBeTruthy();
  });

  it('設定からテーマを切り替えられる。選んでもメニューは閉じない', () => {
    render(<App />);
    openMenu('Settings');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Dark' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('pastable:theme')).toBe('dark');
    expect(choices('Theme')[1]).toEqual(['Dark', 'true']);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Light' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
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
    openMenu('Settings');
    fireEvent.mouseDown(screen.getByRole('tab', { name: '日本語' }));
    // 設定は開いたままで、その場で日本語になる
    expect(screen.getByRole('group', { name: '出力' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '表示' })).toBeTruthy();
    expect(choices('言語')[1]).toEqual(['日本語', 'true']);
    closeMenu();
    expect(document.documentElement.lang).toBe('ja');
    expect(document.title).toBe('Pastable — PDF・画像の文章を貼り付けやすく');
    expect(localStorage.getItem('pastable:lang')).toBe('ja');
    fireEvent.click(screen.getByRole('button', { name: 'サンプル' }));
    expect((screen.getByRole('textbox', { name: '出力' }) as HTMLTextAreaElement).value).toContain(
      'なめらかな形に戻します。',
    );
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /^3段落 · \d+文字 · 改行を13か所つなぎました · ヘッダー・ページ番号を1行取り除きました$/,
    );
    openMenu('設定');
    expect(screen.getByRole('switch', { name: '字下げを残す' })).toBeTruthy();
    closeMenu();
    expect(screen.getByRole('button', { name: 'クリア' })).toBeTruthy();
  });

  it('前に選んだ言語で表示し、英語にも戻せる', () => {
    localStorage.setItem('pastable:lang', 'ja');
    render(<App />);
    expect(screen.getByRole('button', { name: 'ファイルを追加' })).toBeTruthy();
    openMenu('設定');
    fireEvent.click(screen.getByRole('button', { name: 'ライセンス' }));
    expect(screen.getByRole('dialog').textContent).toContain('使用しているソフトウェアとフォント');
    expect(screen.getByRole('dialog').textContent).toContain('Permission is hereby granted, free of charge');
    cleanup();
    localStorage.setItem('pastable:lang', 'en');
    render(<App />);
    expect(screen.getByRole('button', { name: 'Add files' })).toBeTruthy();
  });

  it('ライセンスの一覧に、このアプリと使用している部品・アイコン・書体の表記が出る', () => {
    render(<App />);
    openMenu('Settings');
    fireEvent.click(screen.getByRole('button', { name: 'Licenses' }));
    const dialog = screen.getByRole('dialog');
    const text = dialog.textContent ?? '';
    expect(text).toContain('MIT License');
    expect(text).toContain('Permission is hereby granted, free of charge');
    for (const name of [
      'shadcn/ui',
      'Radix UI',
      'Tailwind CSS',
      'Heroicons',
      'Loading UI',
      'Figtree',
      'Zen Kaku Gothic New',
      'PDF.js',
      'Tesseract.js',
    ]) {
      expect(text).toContain(name);
    }
    expect(text).toContain('SIL Open Font License 1.1');
    expect(text).toContain('Copyright (c) Tailwind Labs, Inc.');
  });
});
