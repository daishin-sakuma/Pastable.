/**
 * 検索エンジンと共有カードに向けた情報：<head> に入れるタグ、構造化データ、サイトマップ、robots.txt。
 * ビルドのときに、言語ごとの HTML（scripts/prerender.mjs）へ書き出す。
 */
import { faqOf } from './analytics';
import { languages, messages } from './i18n';
import type { Lang } from './i18n';
import { APP_NAME } from './name';
import { ORIGIN, REPOSITORY, urlOf } from './urls';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const locales: Record<Lang, string> = { en: 'en_US', ja: 'ja_JP' };

/** 共有カードの画像。文言が入っているので、言語ごとに用意している。 */
const ogImage = (lang: Lang) => `${ORIGIN}/${lang === 'en' ? 'og' : `og-${lang}`}.png`;

/** ほかの言語のページとの対応。どの言語にも当てはまらない人には、英語のページを見せる。 */
const alternates: { hreflang: string; href: string }[] = [
  ...languages.map(({ value }) => ({ hreflang: value, href: urlOf(value) })),
  { hreflang: 'x-default', href: urlOf('en') },
];

/**
 * 構造化データ（schema.org）。サイトの名前、アプリの種類と機能、画面に出している「よくある質問」を伝える。
 * 評価や件数のような、画面にない情報は入れない。
 */
export function structuredData(lang: Lang, version: string) {
  const t = messages[lang];
  const url = urlOf(lang);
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
        '@type': 'WebApplication',
        '@id': `${url}#app`,
        name: APP_NAME,
        url,
        description: t.description,
        inLanguage: lang,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript and WebAssembly',
        softwareVersion: version,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: t.about.features.map(([title]) => title),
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

/** そのページの <head> に入れる、言語ごとのタグ。 */
export function headTags(lang: Lang, version: string): string {
  const t = messages[lang];
  const url = urlOf(lang);
  const image = ogImage(lang);
  const meta = (key: 'name' | 'property', name: string, content: string) =>
    `<meta ${key}="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(t.title)}</title>`,
    meta('name', 'description', t.description),
    `<link rel="canonical" href="${url}" />`,
    ...alternates.map(({ hreflang, href }) => `<link rel="alternate" hreflang="${hreflang}" href="${href}" />`),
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
    meta('property', 'og:image:alt', `${APP_NAME} ${t.tagline}`),
    meta('name', 'twitter:title', t.title),
    meta('name', 'twitter:description', t.description),
    meta('name', 'twitter:image', image),
    // JSON の中の「<」は、script 要素を閉じてしまわないように書き換える
    `<script type="application/ld+json">${JSON.stringify(structuredData(lang, version)).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');
}

/** サイトマップ。言語ごとのページと、その対応を載せる。 */
export function sitemap(modified: Date): string {
  const day = modified.toISOString().slice(0, 10);
  const links = alternates
    .map(({ hreflang, href }) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}" />`)
    .join('\n');
  const urls = languages
    .map(({ value }) => `  <url>\n    <loc>${urlOf(value)}</loc>\n    <lastmod>${day}</lastmod>\n${links}\n  </url>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** すべてのページの巡回を認め、サイトマップの場所を知らせる。 */
export const robots = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
