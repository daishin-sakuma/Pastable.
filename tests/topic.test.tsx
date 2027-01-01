// @vitest-environment happy-dom
/** 主題ごとのページ（端末からコピーした文章、画像の文字認識）：文言、整形の例、サンプル、ページどうしの行き来。 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { defaultOptions, reflowText } from '../src/core';
import { columns } from '../src/core/terminal';
import { messages, messagesOf } from '../src/i18n';
import { samples } from '../src/samples';
import { topics } from '../src/urls';

/** ページのアドレスを変える（どのページを開いたかで、表示が変わる）。 */
const visit = (path: string) => window.history.replaceState(null, '', path);

afterEach(() => {
  cleanup();
  localStorage.clear();
  visit('/');
  document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"]').forEach((link) => link.remove());
});

/** 説明の見出し（入力と出力の見出しのあとにある） */
const heading = () => screen.getAllByRole('heading', { level: 2 }).at(-1)?.textContent;
const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;

describe('文言', () => {
  it('整形の例の「出力」は、例の「入力」を実際に整形した結果と同じ', () => {
    for (const lang of ['en', 'ja'] as const) {
      const { before, after, mono } = messagesOf(lang, 'terminal').about.demo;
      expect(mono).toBe(true);
      expect(reflowText(before.join('\n'), defaultOptions).text).toBe(after);
      // 狭い画面でも枠に収まる幅（40 桁まで）
      for (const line of before) expect(columns(line)).toBeLessThanOrEqual(40);
    }
  });

  it('サンプルは、折り返しをつなぎ、項目と表をそのまま残した文章になる', () => {
    expect(reflowText(samples.terminal, defaultOptions).text).toBe(
      [
        'テストが落ちていた原因は、キャッシュのキーにロケールが入っていなかったことです。そのため、ある言語で作った応答が、別の言語のリクエストに返されることがありました。',
        '',
        'The fix is small: the key now starts with the locale, and a regression test renders the same page in English and Japanese to make sure each request gets its own language back.',
        '',
        '1. キーの先頭にロケールを足しました（src/cache/key.ts）。古いキャッシュは読まれなくなり、期限が来ると消えます。',
        '2. 英語と日本語で同じページを描き、それぞれの言語で返ることを確かめるテストを足しました。',
        '',
        '┌────────────┬──────────┐',
        '│ テスト     │ 結果     │',
        '├────────────┼──────────┤',
        '│ 変更の前   │ 失敗     │',
        '│ 変更のあと │ 成功     │',
        '└────────────┴──────────┘',
        '',
        '確かめるには、npm testを実行してください。',
      ].join('\n'),
    );
  });

  it('差し替えるのは、題・説明・例・使いどころ・使い方・決め方・質問。ほかは、もう 1 つのページと同じ', () => {
    for (const lang of ['en', 'ja'] as const) {
      const base = messages[lang];
      const t = messagesOf(lang, 'terminal');
      expect(t.about.features).toBe(base.about.features);
      expect(t.about.analytics).toBe(base.about.analytics);
      expect(t.sample).toBe(base.sample);
      for (const key of ['heading', 'lead', 'cases', 'steps', 'rules', 'faq', 'nav'] as const) {
        expect(t.about[key]).not.toEqual(base.about[key]);
      }
      // 並べ方が同じなので、数もそろえる（2 × 2 のます目、3 つの手順）
      expect(t.about.lead).toHaveLength(base.about.lead.length);
      expect(t.about.cases).toHaveLength(4);
      expect(base.about.cases).toHaveLength(4);
      expect(t.about.steps).toHaveLength(3);
      // 対応するツールの名前を、説明と質問の答えに書く
      for (const name of ['Claude Code', 'Codex CLI', 'Gemini CLI']) {
        expect(t.description).toContain(name);
        expect(t.about.lead[0]).toContain(name);
        expect(t.about.faq[0][1]).toContain(name);
        // ほかのページからも、名前で案内する
        expect(t.about.nav[0]).toContain(name);
        expect(base.about.faq.some(([, answer]) => answer.includes(name))).toBe(true);
      }
    }
  });

  it('日本語の文言では、英数字と和文のあいだに半角スペースを入れない', () => {
    const texts: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === 'string') texts.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    const { about, ...rest } = messagesOf('ja', 'terminal');
    // 例の「入力」と「出力」は、端末の画面をそのまま写したものなので、除く
    collect([rest, { ...about, demo: { ...about.demo, before: [], after: '' } }]);
    collect(messages.ja.about.cases);
    collect(messages.ja.about.nav);
    collect(messages.ja.about.faq);
    collect({
      ...messagesOf('ja', 'ocr'),
      stats: null,
      fileInfo: null,
      progress: null,
      overall: null,
      fileError: null,
    });
    expect(texts.length).toBeGreaterThan(40);
    const japanese = '[\\u3040-\\u30ff\\u4e00-\\u9fff]';
    for (const text of texts) {
      expect(text).not.toMatch(new RegExp(`[A-Za-z0-9] ${japanese}|${japanese} [A-Za-z0-9]`));
    }
  });
});

describe('画像の文字認識のページの文言', () => {
  it('整形の例の「出力」は、例の「入力」を実際に整形した結果と同じ', () => {
    for (const lang of ['en', 'ja'] as const) {
      const { before, after, mono } = messagesOf(lang, 'ocr').about.demo;
      expect(mono).toBe(false);
      expect(reflowText(before.join('\n'), defaultOptions).text).toBe(after);
    }
  });

  it('題・説明・見出し・使いどころ・質問を差し替える。改行の決め方は、PDF のページと同じ', () => {
    for (const lang of ['en', 'ja'] as const) {
      const base = messages[lang];
      const t = messagesOf(lang, 'ocr');
      for (const key of ['heading', 'lead', 'cases', 'steps', 'faq', 'nav', 'rulesIntro'] as const) {
        expect(t.about[key]).not.toEqual(base.about[key]);
      }
      expect(t.about.rules).toBe(base.about.rules);
      expect(t.about.cases).toHaveLength(4);
      expect(t.about.steps).toHaveLength(3);
      // 最初のページと同じ質問は、答えも同じものを使う
      const same = t.about.faq.filter((entry) => base.about.faq.includes(entry));
      expect(same).toHaveLength(3);
    }
    expect(messagesOf('ja', 'ocr').description).toContain('縦書き');
    expect(messagesOf('en', 'ocr').description).toContain('vertical');
    expect(samples.ocr).toBe(samples.pdf);
  });

  it('題と説明は、どのページとも重ならない', () => {
    for (const lang of ['en', 'ja'] as const) {
      const all = topics.map((topic) => messagesOf(lang, topic));
      expect(new Set(all.map((t) => t.title)).size).toBe(topics.length);
      expect(new Set(all.map((t) => t.description)).size).toBe(topics.length);
      expect(new Set(all.map((t) => t.about.heading)).size).toBe(topics.length);
    }
  });
});

describe('ページ', () => {
  it('/ocr/ と /ja/ocr/ を開くと、画像の文字認識の題・見出し・入力欄の案内になる', () => {
    visit('/ocr/');
    render(<App />);
    expect(document.title).toBe('Pastable. — Free image to text OCR, with vertical Japanese');
    expect(heading()).toBe('Turn images and scans into text that pastes cleanly');
    expect(input('Original text').placeholder).toBe(messagesOf('en', 'ocr').inputPlaceholder);
    expect(location.pathname).toBe('/ocr/');
    cleanup();
    visit('/ja/ocr/');
    render(<App />);
    expect(document.title).toBe('Pastable. — 画像の文字起こし（縦書き対応・無料のOCR）');
    expect(heading()).toBe('画像やスキャンの文字を、そのまま貼り付けられる文章に');
    expect(screen.getByRole('link', { name: 'English' }).getAttribute('href')).toBe('/ocr/');
  });

  it('/terminal/ を開くと、端末からコピーした文章の題・見出し・例・入力欄の案内になる', () => {
    visit('/terminal/');
    render(<App />);
    const t = messagesOf('en', 'terminal');
    expect(document.title).toBe('Pastable. — Fix line breaks in text copied from Claude Code');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(t.tagline);
    expect(heading()).toBe('Remove the line breaks a terminal adds to copied text');
    expect(screen.getByRole('figure').getAttribute('aria-label')).toBe(t.about.demo.label);
    // 例の「入力」は等幅の書体で、行頭の空白もそのまま出す
    const first = screen.getByText(t.about.demo.before[1], { normalizer: (text) => text });
    expect(first.closest('p')?.className).toContain('font-mono');
    expect(input('Original text').placeholder).toBe(t.inputPlaceholder);
    expect(screen.getByRole('heading', { level: 4, name: 'Which tools does it work with?' })).toBeTruthy();
    expect(location.pathname).toBe('/terminal/');
  });

  it('「サンプル」は、端末からコピーした文章を入れる', () => {
    visit('/terminal/');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sample' }));
    expect(input('Original text').value).toBe(samples.terminal);
    expect(input('Cleaned-up text').value).toContain('│ 変更の前   │ 失敗     │');
    expect(input('Cleaned-up text').value).not.toContain('⏺');
  });

  it('/ja/terminal/ は日本語で表示し、言語を切り替えると、同じ主題の英語のページになる', () => {
    visit('/ja/terminal/');
    render(<App />);
    expect(document.documentElement.lang).toBe('ja');
    expect(document.title).toBe('Pastable. — Claude CodeなどAIのCLIのコピペの改行を削除');
    expect(heading()).toBe('ターミナルからのコピペで入る余計な改行を、きれいに取り除く');
    const link = screen.getByRole('link', { name: 'English' });
    expect(link.getAttribute('href')).toBe('/terminal/');
    fireEvent.click(link);
    expect(heading()).toBe('Remove the line breaks a terminal adds to copied text');
    expect(location.pathname).toBe('/terminal/');
  });

  it('前に日本語を選んだ人が /terminal/ を開くと、日本語のページのアドレスになる', () => {
    localStorage.setItem('pastable:lang', 'ja');
    visit('/terminal/');
    render(<App />);
    expect(heading()).toBe('ターミナルからのコピペで入る余計な改行を、きれいに取り除く');
    expect(location.pathname).toBe('/ja/terminal/');
  });

  it('index.html の先頭のスクリプトは、/terminal/ からも日本語のページへ送る', () => {
    const script = readFileSync('index.html', 'utf8');
    expect(script).toContain("lang === 'ja' && /^\\/((terminal|ocr)\\/)?$/.test(location.pathname)");
    expect(script).toContain("location.replace('/ja' + location.pathname + location.search + location.hash)");
  });
});

describe('ページどうしの行き来', () => {
  it('どのページにも、ほかのページへのリンクがある（検索エンジンがたどれる）', () => {
    render(<App />);
    const links = screen.getAllByRole('link', { name: 'Fix text copied from a terminal' });
    // 「こんなときに」の下と、ページのいちばん下
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/terminal/', '/terminal/']);
    cleanup();
    visit('/ja/terminal/');
    render(<App />);
    const hrefs = (name: string) => screen.getAllByRole('link', { name }).map((link) => link.getAttribute('href'));
    expect(hrefs('PDFからコピーした文章を整える')).toEqual(['/ja/', '/ja/']);
    expect(hrefs('画像の文字を読み取る（OCR）')).toEqual(['/ja/ocr/', '/ja/ocr/']);
    // 案内には、どんなときのページかを添える
    expect(screen.getByText(/写真やスクリーンショット、スキャンしたPDFの文字を取り出すとき/)).toBeTruthy();
  });

  it('リンクを押すと、読み込み直さずに切り替わり、入力した内容は残る。「戻る」で戻れる', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<link rel="canonical" href="https://prorsus.vercel.app/" />' +
        '<link rel="alternate" hreflang="en" href="https://prorsus.vercel.app/" />' +
        '<link rel="alternate" hreflang="ja" href="https://prorsus.vercel.app/ja/" />' +
        '<link rel="alternate" hreflang="x-default" href="https://prorsus.vercel.app/" />',
    );
    render(<App />);
    fireEvent.change(input('Original text'), { target: { value: 'kept text' } });
    const before = history.length;
    fireEvent.click(screen.getAllByRole('link', { name: 'Fix text copied from a terminal' })[0]);
    expect(heading()).toBe('Remove the line breaks a terminal adds to copied text');
    expect(location.pathname).toBe('/terminal/');
    expect(history.length).toBe(before + 1);
    expect(input('Original text').value).toBe('kept text');
    expect(document.title).toBe('Pastable. — Fix line breaks in text copied from Claude Code');
    // 正規の URL と、ほかの言語のページとの対応も、このページのものになる
    const href = (selector: string) => document.head.querySelector(selector)?.getAttribute('href');
    expect(href('link[rel="canonical"]')).toBe('https://prorsus.vercel.app/terminal/');
    expect(href('link[hreflang="ja"]')).toBe('https://prorsus.vercel.app/ja/terminal/');
    expect(href('link[hreflang="x-default"]')).toBe('https://prorsus.vercel.app/terminal/');

    // 「戻る」を押したとき（アドレスが先に変わり、そのあと知らせが来る）
    visit('/');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(heading()).toBe('Remove the line breaks a PDF adds to copied text');
    expect(input('Original text').value).toBe('kept text');
    expect(href('link[rel="canonical"]')).toBe('https://prorsus.vercel.app/');
  });

  it('新しいタブで開く操作（⌘ を押しながら、など）は、ブラウザに任せる', () => {
    render(<App />);
    const link = screen.getAllByRole('link', { name: 'Fix text copied from a terminal' })[0];
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(heading()).toBe('Remove the line breaks a PDF adds to copied text');
  });
});
