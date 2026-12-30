/** ビルドのときに、言語ごとの HTML と、サイトマップ・robots.txt を作る（scripts/prerender.mjs から呼ぶ）。 */
import { renderToString } from 'react-dom/server';
import App from './App';
import { languages } from './i18n';
import type { Lang } from './i18n';
import { headTags, robots, sitemap } from './seo';
import { paths } from './urls';

export interface Page {
  lang: Lang;
  /** 書き出す場所（/ か /ja/） */
  path: string;
  /** <head> に入れるタグ */
  head: string;
  /** 最初の画面の HTML。読み込んだあと、画面はこれをそのまま引き継ぐ */
  body: string;
}

export function pages(): Page[] {
  return languages.map(({ value: lang }) => ({
    lang,
    path: paths[lang],
    head: headTags(lang, __APP_VERSION__),
    body: renderToString(<App lang={lang} />),
  }));
}

/** ページのほかに置くファイル。 */
export function files(modified: Date): Record<string, string> {
  return { 'sitemap.xml': sitemap(modified), 'robots.txt': robots };
}
