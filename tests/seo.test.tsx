/** 検索エンジンと共有カードに向けた出力：言語ごとの URL、<head> のタグ、構造化データ、サイトマップ、書き出す HTML。 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { faqOf } from '../src/analytics';
import { files, pages } from '../src/entry-server';
import { defaultOptions, reflowText } from '../src/core';
import { messages, messagesOf } from '../src/i18n';
import { headTags, llms, robots, sitemap, structuredData } from '../src/seo';
import { isPage, pathLang, pathOf, paths, pathTopic, topics, urlOf } from '../src/urls';

/** タグを取り除いた、画面に出る文字。行の中の区切り（span）は語を分けないので、ブラウザと同じく、つなげて読む。 */
const textOf = (html: string) =>
  html
    .replace(/<svg.*?<\/svg>/gs, '')
    .replace(/<\/?span[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('説明のセクションの例', () => {
  it('例の「出力」は、例の「入力」を実際に整形した結果と同じ', () => {
    for (const lang of ['en', 'ja'] as const) {
      const { before, after } = messages[lang].about.demo;
      const { text, stats } = reflowText(before.join('\n'), defaultOptions);
      expect(text).toBe(after);
      // ページ番号の行を 1 つ取り除き、段落は 2 つ残る
      expect(stats.removed).toBe(1);
      expect(stats.paragraphs).toBe(2);
    }
  });

  it('例は図として出し、入力と出力の境目にロゴを置く。書き出した HTML では、境目はまんなか', () => {
    const all = pages();
    expect(all.map((page) => page.path)).toEqual(['/', '/ja/', '/terminal/', '/ja/terminal/', '/ocr/', '/ja/ocr/']);
    for (const { lang, topic, body } of all) {
      const { demo } = messagesOf(lang, topic).about;
      const figure = body.match(/<figure[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/figure>/s);
      expect(figure?.[1]).toBe(demo.label);
      expect(figure?.[2]).toContain(demo.before[0]);
      expect(figure?.[2]).toContain(demo.after.split('\n')[0]);
      // 入力 → ロゴ → 出力 の順
      const [input, logo, output] = [
        `>${messages[lang].original}<`,
        'viewBox="0 0 1024 1024"',
        `>${messages[lang].cleaned}<`,
      ].map((mark) => figure?.[2].indexOf(mark) ?? -1);
      expect(input).toBeGreaterThanOrEqual(0);
      expect(logo).toBeGreaterThan(input);
      expect(output).toBeGreaterThan(logo);
      expect(figure?.[2]).toContain('role="slider"');
      expect(figure?.[2]).toContain(`aria-label="${demo.slider}"`);
      expect(figure?.[2]).toContain('aria-valuenow="50"');
    }
  });
});

describe('言語ごとの URL', () => {
  it('/ は英語、/ja/ は日本語のページ', () => {
    expect(paths).toEqual({ en: '/', ja: '/ja/' });
    expect(urlOf('en')).toBe('https://prorsus.vercel.app/');
    expect(urlOf('ja')).toBe('https://prorsus.vercel.app/ja/');
  });

  it('端末からコピーした文章のページは、それぞれの言語のページの下の terminal/ にある', () => {
    expect(topics).toEqual(['pdf', 'terminal', 'ocr']);
    expect(pathOf('ja', 'ocr')).toBe('/ja/ocr/');
    expect(pathTopic('/ocr/')).toBe('ocr');
    expect(pathTopic('/ja/ocr')).toBe('ocr');
    expect(isPage('/ja/ocr/')).toBe(true);
    expect(pathOf('en')).toBe('/');
    expect(pathOf('ja', 'pdf')).toBe('/ja/');
    expect(pathOf('en', 'terminal')).toBe('/terminal/');
    expect(urlOf('ja', 'terminal')).toBe('https://prorsus.vercel.app/ja/terminal/');
    for (const path of ['/terminal/', '/terminal', '/ja/terminal/', '/ja/terminal'])
      expect(pathTopic(path)).toBe('terminal');
    for (const path of ['/', '/ja/', '/terminals/', '/ja/x/terminal/']) expect(pathTopic(path)).toBe('pdf');
    expect(pathLang('/ja/terminal/')).toBe('ja');
    expect(pathLang('/terminal/')).toBeNull();
    // アドレスを書き換えるのは、このサイトのページを開いているときだけ
    for (const path of ['/', '/ja', '/ja/', '/terminal', '/terminal/', '/ja/terminal/'])
      expect(isPage(path)).toBe(true);
    for (const path of ['/japan/', '/ja/x', '/terminal/x', '/index.html']) expect(isPage(path)).toBe(false);
  });

  it('アドレスが /ja/ のときだけ、アドレスから言語が決まる', () => {
    expect(pathLang('/ja/')).toBe('ja');
    expect(pathLang('/ja')).toBe('ja');
    // / は、前に選んだ言語やブラウザの設定に合わせる
    expect(pathLang('/')).toBeNull();
    expect(pathLang('/japan/')).toBeNull();
  });
});

describe('<head> のタグ', () => {
  it('題・説明・正規の URL・ほかの言語のページとの対応を、言語ごとに入れる', () => {
    const ja = headTags('ja', '1.2.3');
    expect(ja).toContain('<title>Pastable. — PDFコピペの余計な改行を削除する整形ツール</title>');
    expect(ja).toContain(`<meta name="description" content="${messages.ja.description}" />`);
    expect(ja).toContain('<link rel="canonical" href="https://prorsus.vercel.app/ja/" />');
    expect(ja).toContain('<link rel="alternate" hreflang="en" href="https://prorsus.vercel.app/" />');
    expect(ja).toContain('<link rel="alternate" hreflang="ja" href="https://prorsus.vercel.app/ja/" />');
    // どの言語にも当てはまらない人には、英語のページを見せる
    expect(ja).toContain('<link rel="alternate" hreflang="x-default" href="https://prorsus.vercel.app/" />');

    const en = headTags('en', '1.2.3');
    expect(en).toContain('<title>Pastable. — Remove line breaks from copied PDF text</title>');
    expect(en).toContain('<link rel="canonical" href="https://prorsus.vercel.app/" />');
    // 対応の書き方は、どちらのページでも同じ（互いに指し合う）
    expect(en.match(/<link rel="alternate"[^>]+>/g)).toEqual(ja.match(/<link rel="alternate"[^>]+>/g));
  });

  it('共有カードの題・説明・画像も、そのページの言語のものにする', () => {
    const ja = headTags('ja', '1.2.3');
    expect(ja).toContain('<meta property="og:url" content="https://prorsus.vercel.app/ja/" />');
    expect(ja).toContain('<meta property="og:locale" content="ja_JP" />');
    expect(ja).toContain('<meta property="og:locale:alternate" content="en_US" />');
    expect(ja).toContain('<meta property="og:image" content="https://prorsus.vercel.app/og-ja.png" />');
    expect(ja).toContain(`<meta property="og:title" content="${messages.ja.title}" />`);
    const en = headTags('en', '1.2.3');
    expect(en).toContain('<meta property="og:locale" content="en_US" />');
    expect(en).toContain('<meta property="og:image" content="https://prorsus.vercel.app/og.png" />');
    expect(en).toContain('<meta name="twitter:image" content="https://prorsus.vercel.app/og.png" />');
  });

  it('端末からコピーした文章のページには、そのページの題・説明・正規の URL・言語の対応を入れる', () => {
    const ja = headTags('ja', '1.2.3', 'terminal');
    expect(ja).toContain(`<title>${messagesOf('ja', 'terminal').title}</title>`);
    expect(ja).toContain(`<meta name="description" content="${messagesOf('ja', 'terminal').description}" />`);
    expect(ja).toContain('<link rel="canonical" href="https://prorsus.vercel.app/ja/terminal/" />');
    expect(ja).toContain('<meta property="og:url" content="https://prorsus.vercel.app/ja/terminal/" />');
    // 言語の対応は、同じ主題のページどうしで指し合う
    expect(ja.match(/<link rel="alternate"[^>]+>/g)).toEqual([
      '<link rel="alternate" hreflang="en" href="https://prorsus.vercel.app/terminal/" />',
      '<link rel="alternate" hreflang="ja" href="https://prorsus.vercel.app/ja/terminal/" />',
      '<link rel="alternate" hreflang="x-default" href="https://prorsus.vercel.app/terminal/" />',
    ]);
    expect(headTags('en', '1.2.3', 'terminal').match(/<link rel="alternate"[^>]+>/g)).toEqual(
      ja.match(/<link rel="alternate"[^>]+>/g),
    );
    // 題と説明は、もう 1 つのページと重ならない
    expect(messagesOf('ja', 'terminal').title).not.toBe(messages.ja.title);
    expect(messagesOf('en', 'terminal').description).not.toBe(messages.en.description);
    // 共有カードの画像は同じものなので、画像の説明も同じ
    expect(ja).toContain(`<meta property="og:image:alt" content="Pastable. ${messages.ja.tagline}" />`);
  });

  it('題と説明は、検索結果で途中までしか出ない長さにしない', () => {
    // 目安：題は英語で 60 字、日本語で 30 字ほど。説明は英語で 150 字、日本語で 90 字ほど（幅にして 1000px ほど）。
    // 和文の中の英数字は、幅が全角の半分なので、半分として数える
    const width = (text: string) => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x2000 ? 0.5 : 1), 0);
    for (const topic of topics) {
      expect(messagesOf('en', topic).title.length).toBeLessThanOrEqual(60);
      expect(messagesOf('en', topic).description.length).toBeLessThanOrEqual(150);
      expect(width(messagesOf('ja', topic).title)).toBeLessThanOrEqual(30);
      expect(width(messagesOf('ja', topic).description)).toBeLessThanOrEqual(95);
    }
    expect(messages.ja.description.length).toBeLessThanOrEqual(95);
  });
});

describe('所有の確認', () => {
  it('Google Search Console の確認用のタグが、どのページの <head> にも入る', () => {
    // 言語ごとのページは index.html をもとに書き出すので、ここにあれば両方に入る。外すと確認が取り消される
    const head = readFileSync('index.html', 'utf8').split('</head>')[0];
    expect(head).toMatch(/<meta name="google-site-verification" content="[\w-]{20,}" \/>/);
  });
});

describe('アイコンとウェブアプリマニフェスト', () => {
  const head = readFileSync('index.html', 'utf8').split('</head>')[0];

  it('ファビコンは PNG・SVG・ICO を、ホーム画面用のアイコンとマニフェストとあわせて指定する', () => {
    expect(head).toContain('<link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />');
    expect(head).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
    expect(head).toContain('<link rel="icon" href="/favicon.ico" sizes="32x32" />');
    expect(head).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
    expect(head).toContain('<meta name="apple-mobile-web-app-title" content="Pastable." />');
    expect(head).toContain('<link rel="manifest" href="/site.webmanifest" />');
  });

  it('マニフェストに、名前と、192px・512px のアイコンがある（ファイルの大きさも合っている）', () => {
    const manifest = JSON.parse(readFileSync('public/site.webmanifest', 'utf8')) as {
      name: string;
      short_name: string;
      start_url: string;
      icons: { src: string; sizes: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({ name: 'Pastable.', short_name: 'Pastable.', start_url: '/' });
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icon of [...manifest.icons, { src: '/favicon-96x96.png', sizes: '96x96' }]) {
      // PNG の幅と高さは、先頭から 16 バイト目と 20 バイト目に入っている
      const png = readFileSync(`public${icon.src}`);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });
});

describe('構造化データ', () => {
  it('サイト・ページ・アプリ・よくある質問を伝える', () => {
    const graph = structuredData('ja', '1.2.3')['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual(['WebSite', 'WebPage', 'WebApplication', 'FAQPage']);
    const [site, page, app, faq] = graph;
    expect(site).toMatchObject({ name: 'Pastable.', url: 'https://prorsus.vercel.app/' });
    expect(page).toMatchObject({
      url: 'https://prorsus.vercel.app/ja/',
      name: messages.ja.title,
      description: messages.ja.description,
      about: { '@id': 'https://prorsus.vercel.app/ja/#app' },
    });
    expect(app).toMatchObject({
      url: 'https://prorsus.vercel.app/ja/',
      inLanguage: 'ja',
      softwareVersion: '1.2.3',
      isAccessibleForFree: true,
      offers: { price: '0' },
    });
    // 画面に出していない評価や件数は入れない
    expect(JSON.stringify(graph)).not.toMatch(/aggregateRating|review/i);
    // 質問と答えは、画面に出しているものと同じ
    expect((faq as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }).mainEntity).toEqual(
      faqOf(messages.ja).map(([name, text]) => ({
        '@type': 'Question',
        name,
        acceptedAnswer: { '@type': 'Answer', text },
      })),
    );
  });

  it('JSON として読める形で <head> に入る', () => {
    const json = headTags('en', '1.2.3').match(/<script type="application\/ld\+json">(.*)<\/script>/s)?.[1] ?? '';
    expect(json).not.toContain('<');
    expect(JSON.parse(json)['@graph']).toHaveLength(4);
  });

  it('端末からコピーした文章のページでは、そのページの題と質問を伝え、アプリは最初のページと同じものを指す', () => {
    const [, page, app, faq] = structuredData('ja', '1.2.3', 'terminal')['@graph'];
    const t = messagesOf('ja', 'terminal');
    expect(page).toMatchObject({
      '@id': 'https://prorsus.vercel.app/ja/terminal/#page',
      url: 'https://prorsus.vercel.app/ja/terminal/',
      name: t.title,
      description: t.description,
      about: { '@id': 'https://prorsus.vercel.app/ja/#app' },
    });
    expect(app).toEqual(structuredData('ja', '1.2.3')['@graph'][2]);
    expect(faq).toMatchObject({ '@id': 'https://prorsus.vercel.app/ja/terminal/#faq' });
    expect((faq as { mainEntity: { name: string }[] }).mainEntity.map((q) => q.name)).toEqual(
      faqOf(t).map(([question]) => question),
    );
  });
});

describe('サイトマップと robots.txt', () => {
  it('言語と主題ごとのページと、その対応を載せる', () => {
    const xml = sitemap(new Date('2026-12-30T12:00:00Z'));
    expect(xml.match(/<loc>[^<]+<\/loc>/g)).toEqual([
      '<loc>https://prorsus.vercel.app/</loc>',
      '<loc>https://prorsus.vercel.app/ja/</loc>',
      '<loc>https://prorsus.vercel.app/terminal/</loc>',
      '<loc>https://prorsus.vercel.app/ja/terminal/</loc>',
      '<loc>https://prorsus.vercel.app/ocr/</loc>',
      '<loc>https://prorsus.vercel.app/ja/ocr/</loc>',
    ]);
    expect(xml.match(/<lastmod>2026-12-30<\/lastmod>/g)).toHaveLength(6);
    // 言語の対応は、同じ主題のページどうし
    expect(xml.match(/hreflang="ja" href="https:\/\/prorsus\.vercel\.app\/ja\/"/g)).toHaveLength(2);
    expect(xml.match(/hreflang="ja" href="https:\/\/prorsus\.vercel\.app\/ja\/terminal\/"/g)).toHaveLength(2);
    expect(xml.match(/hreflang="x-default" href="https:\/\/prorsus\.vercel\.app\/terminal\/"/g)).toHaveLength(2);
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(6);
  });

  it('すべてのページの巡回を認め、サイトマップの場所を知らせる', () => {
    expect(robots).toBe('User-agent: *\nAllow: /\n\nSitemap: https://prorsus.vercel.app/sitemap.xml\n');
    expect(Object.keys(files(new Date()))).toEqual(['sitemap.xml', 'robots.txt', 'llms.txt']);
  });

  it('AI のアシスタントに向けたあらまし（llms.txt）に、どのページが何のためのものかと、よくある質問を書く', () => {
    const text = llms();
    expect(text.startsWith('# Pastable.\n\n> ')).toBe(true);
    for (const topic of topics) {
      for (const lang of ['en', 'ja'] as const) {
        const t = messagesOf(lang, topic);
        expect(text).toContain(`- [${t.about.nav[1]}](${urlOf(lang, topic)}): ${t.description}`);
      }
      // 質問と答えは、画面に出しているものと同じ
      for (const [question, answer] of messagesOf('en', topic).about.faq) {
        expect(text).toContain(`### ${question}\n\n${answer}\n`);
      }
    }
    // 同じ質問は 1 回だけ
    expect(text.match(/^### Is it free\?$/gm)).toHaveLength(1);
    expect(text).toContain('(https://github.com/daishin-sakuma/Pastable.)');
  });
});

describe('書き出す HTML', () => {
  const [en, ja] = pages();

  it('言語ごとに、最初の画面と説明の文章が HTML に入る', () => {
    expect([en.lang, en.path, ja.lang, ja.path]).toEqual(['en', '/', 'ja', '/ja/']);
    const english = textOf(en.body);
    expect(english).toContain('Pastable. Copy text from PDFs and images without stray line breaks or spaces.');
    expect(english).toContain('Remove the line breaks a PDF adds to copied text');
    expect(english).toContain('Are my files uploaded anywhere?');
    const japanese = textOf(ja.body);
    expect(japanese).toContain('Pastable. PDFや画像の文章から、余計な改行や空白を取り除きます。');
    expect(japanese).toContain('PDFのコピペで入る余計な改行を、きれいに取り除く');
    expect(japanese).toContain('縦書きの文章も読めますか？');
    // 別の言語の文章は混ざらない
    expect(japanese).not.toContain('Are my files uploaded anywhere?');
    expect(english).not.toContain('よくある質問');
  });

  it('見出しは、ページの題（h1）が 1 つ、その下に入力・出力・説明（h2）が並ぶ', () => {
    for (const page of [en, ja]) {
      expect(page.body.match(/<h1[ >]/g)).toHaveLength(1);
      expect(page.body.match(/<h2[ >]/g)).toHaveLength(3);
      expect(page.body.match(/<h3[ >]/g)).toHaveLength(5);
    }
  });

  it('ページの題（h1）は、名前だけでなく、何をするものかの 1 文を含む', () => {
    const heading = (html: string) => textOf(html.match(/<h1[ >].*?<\/h1>/s)?.[0] ?? '').trim();
    expect(heading(en.body)).toBe('Pastable. Copy text from PDFs and images without stray line breaks or spaces.');
    expect(heading(ja.body)).toBe('Pastable. PDFや画像の文章から、余計な改行や空白を取り除きます。');
  });

  it('題に使った言葉は、本文にも出てくる', () => {
    const english = textOf(en.body).toLowerCase();
    for (const word of ['pastable', 'remove', 'line breaks', 'copied', 'pdf', 'text']) expect(english).toContain(word);
    const japanese = textOf(ja.body);
    for (const word of ['Pastable.', 'PDF', 'コピペ', '余計な改行', '整形ツール']) expect(japanese).toContain(word);
  });

  it('ほかの言語のページへ、たどれるリンクがある', () => {
    expect(en.body).toMatch(/<a [^>]*href="\/ja\/"[^>]*hrefLang="ja"[^>]*>日本語<\/a>/i);
    expect(ja.body).toMatch(/<a [^>]*href="\/"[^>]*hrefLang="en"[^>]*>English<\/a>/i);
  });
});
