/**
 * 検索エンジンと共有カードに向けた情報：<head> に入れるタグ、構造化データ、サイトマップ、robots.txt。
 * ビルドのときに、言語ごとの HTML（scripts/prerender.mjs）へ書き出す。
 */
import { faqOf } from './analytics';
import { languages, messages, messagesOf } from './i18n';
import type { Lang } from './i18n';
import { APP_NAME } from './name';
import { ORIGIN, REPOSITORY, topics, urlOf } from './urls';
import type { Topic } from './urls';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const locales: Record<Lang, string> = { en: 'en_US', ja: 'ja_JP' };

/** 共有カードの画像。文言が入っているので、言語ごとに用意している。 */
const ogImage = (lang: Lang) => `${ORIGIN}/${lang === 'en' ? 'og' : `og-${lang}`}.png`;

/** ほかの言語の同じ主題のページとの対応。どの言語にも当てはまらない人には、英語のページを見せる。 */
const alternatesOf = (topic: Topic): { hreflang: string; href: string }[] => [
  ...languages.map(({ value }) => ({ hreflang: value, href: urlOf(value, topic) })),
  { hreflang: 'x-default', href: urlOf('en', topic) },
];

/**
 * 構造化データ（schema.org）。サイトの名前、そのページの題と説明、アプリの種類と機能、画面に出している「よくある質問」を伝える。
 * 評価や件数のような、画面にない情報は入れない。
 * アプリは 1 つなので、どの主題のページでも同じもの（その言語の最初のページのもの）として書く。
 */
export function structuredData(lang: Lang, version: string, topic: Topic = 'pdf') {
  const t = messagesOf(lang, topic);
  const url = urlOf(lang, topic);
  const app = urlOf(lang);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${ORIGIN}/#website`,
        url: `${ORIGIN}/`,
        name: APP_NAME,
        inLanguage: languages.map(({ value }) => value),
      },
      {
        '@type': 'WebPage',
        '@id': `${url}#page`,
        url,
        name: t.title,
        description: t.description,
        inLanguage: lang,
        isPartOf: { '@id': `${ORIGIN}/#website` },
        about: { '@id': `${app}#app` },
        mainEntity: { '@id': `${app}#app` },
        primaryImageOfPage: ogImage(lang),
      },
      {
        '@type': 'WebApplication',
        '@id': `${app}#app`,
        name: APP_NAME,
        url: app,
        description: messages[lang].description,
        inLanguage: lang,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript and WebAssembly',
        softwareVersion: version,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: messages[lang].about.features.map(([title]) => title),
        image: ogImage(lang),
        license: 'https://opensource.org/license/mit',
        sameAs: [REPOSITORY],
        isPartOf: { '@id': `${ORIGIN}/#website` },
      },
      {
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        inLanguage: lang,
        mainEntity: faqOf(t).map(([question, answer]) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  };
}

/** そのページの <head> に入れる、言語と主題ごとのタグ。 */
export function headTags(lang: Lang, version: string, topic: Topic = 'pdf'): string {
  const t = messagesOf(lang, topic);
  const url = urlOf(lang, topic);
  const image = ogImage(lang);
  const meta = (key: 'name' | 'property', name: string, content: string) =>
    `<meta ${key}="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(t.title)}</title>`,
    meta('name', 'description', t.description),
    `<link rel="canonical" href="${url}" />`,
    ...alternatesOf(topic).map(
      ({ hreflang, href }) => `<link rel="alternate" hreflang="${hreflang}" href="${href}" />`,
    ),
    meta('property', 'og:title', t.title),
    meta('property', 'og:description', t.description),
    meta('property', 'og:url', url),
    meta('property', 'og:locale', locales[lang]),
    ...languages
      .filter(({ value }) => value !== lang)
      .map(({ value }) => meta('property', 'og:locale:alternate', locales[value])),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    // 画像に入っている文言は、どの主題のページでも同じ（最初のページのもの）
    meta('property', 'og:image:alt', `${APP_NAME} ${messages[lang].tagline}`),
    meta('name', 'twitter:title', t.title),
    meta('name', 'twitter:description', t.description),
    meta('name', 'twitter:image', image),
    // JSON の中の「<」は、script 要素を閉じてしまわないように書き換える
    `<script type="application/ld+json">${JSON.stringify(structuredData(lang, version, topic)).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');
}

/** サイトマップ。言語と主題ごとのページと、ほかの言語の同じ主題のページとの対応を載せる。 */
export function sitemap(modified: Date): string {
  const day = modified.toISOString().slice(0, 10);
  const urls = topics
    .flatMap((topic) => {
      const links = alternatesOf(topic)
        .map(({ hreflang, href }) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}" />`)
        .join('\n');
      return languages.map(
        ({ value }) =>
          `  <url>\n    <loc>${urlOf(value, topic)}</loc>\n    <lastmod>${day}</lastmod>\n${links}\n  </url>`,
      );
    })
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * AI のアシスタントや検索に向けた、このサイトのあらまし（/llms.txt。Markdown で書く取り決め）。
 * 何をするものか、どのページが何のためのものか、画面に出している「よくある質問」を、英語でまとめる。
 * 文言は画面と同じものを使うので、画面を直せば、ここも変わる。
 */
export function llms(): string {
  const page = (lang: Lang) =>
    topics.map((topic) => {
      const t = messagesOf(lang, topic);
      return `- [${t.about.nav[1]}](${urlOf(lang, topic)}): ${t.description}`;
    });
  const questions = new Map<string, string>();
  for (const topic of topics)
    for (const [question, answer] of messagesOf('en', topic).about.faq) questions.set(question, answer);
  return [
    `# ${APP_NAME}`,
    '',
    `> ${messages.en.description} ${APP_NAME} is a free, open-source web app (MIT License). Files and text are processed inside the browser and are never uploaded.`,
    '',
    '## Pages',
    '',
    ...page('en'),
    '',
    '## Pages in Japanese',
    '',
    ...page('ja'),
    '',
    '## What it does',
    '',
    ...messages.en.about.features.map(([title, body]) => `- ${title}: ${body}`),
    '',
    '## Questions',
    '',
    ...[...questions].flatMap(([question, answer]) => [`### ${question}`, '', answer, '']),
    '## Source',
    '',
    `- [Source code on GitHub](${REPOSITORY})`,
    '',
  ].join('\n');
}

/** すべてのページの巡回を認め、サイトマップの場所を知らせる。 */
export const robots = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
