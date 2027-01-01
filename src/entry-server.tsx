/** ビルドのときに、言語と主題ごとの HTML と、サイトマップ・robots.txt を作る（scripts/prerender.mjs から呼ぶ）。 */
import { renderToString } from 'react-dom/server';
import App from './App';
import { languages } from './i18n';
import type { Lang } from './i18n';
import { headTags, llms, robots, sitemap } from './seo';
import { pathOf, topics } from './urls';
import type { Topic } from './urls';

export interface Page {
  lang: Lang;
  topic: Topic;
  /** 書き出す場所（/、/ja/、/terminal/、/ja/terminal/、/ocr/、/ja/ocr/） */
  path: string;
  /** <head> に入れるタグ */
  head: string;
  /** 最初の画面の HTML。読み込んだあと、画面はこれをそのまま引き継ぐ */
  body: string;
}

export function pages(): Page[] {
  return topics.flatMap((topic) =>
    languages.map(({ value: lang }) => ({
      lang,
      topic,
      path: pathOf(lang, topic),
      head: headTags(lang, __APP_VERSION__, topic),
      body: renderToString(<App lang={lang} topic={topic} />),
    })),
  );
}

/** ページのほかに置くファイル。 */
export function files(modified: Date): Record<string, string> {
  return { 'sitemap.xml': sitemap(modified), 'robots.txt': robots, 'llms.txt': llms() };
}
