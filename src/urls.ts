/** このアプリの URL。言語ごとにページを分けている（検索エンジンが、それぞれの言語のページを別々に登録できるように）。 */
import type { Lang } from './i18n';

/** 本番の URL。canonical、OG、サイトマップに使う。URL が変わったら、ここを書き換える。 */
export const ORIGIN = 'https://prorsus.vercel.app';

/**
 * Google Analytics の測定 ID（G- で始まる）。空にすると、計測に関するものは画面に何も出ず、何も送らない。
 * 計測するのは、上の ORIGIN で開いたときだけ（src/analytics.ts）。
 */
export const ANALYTICS_ID: string = 'G-J78Z7C0CY9';

/** ソースコードの置き場所。 */
export const REPOSITORY = 'https://github.com/daishin-sakuma/Pastable.';

/** 作者のページ（GitHub のプロフィール）。いちばん下の作者名から開く。 */
export const AUTHOR_URL = 'https://github.com/daishin-sakuma';

/** 言語ごとのページ。/ は英語（どの言語にも当てはまらない人にも見せるページ）、/ja/ は日本語。 */
export const paths: Record<Lang, string> = { en: '/', ja: '/ja/' };

/**
 * ページの主題。道具は同じで、題・見出し・説明・整形の例が違う（検索する人の目的ごとに、ページを分けている）。
 * pdf は PDF からコピーした文章、terminal は端末（AI の CLI など）からコピーした文章、ocr は画像の文字認識。
 */
export type Topic = 'pdf' | 'terminal' | 'ocr';

export const topics: Topic[] = ['pdf', 'terminal', 'ocr'];

const topicPaths: Record<Topic, string> = { pdf: '', terminal: 'terminal/', ocr: 'ocr/' };

/** 言語と主題ごとのページの場所（/、/ja/、/terminal/、/ja/terminal/、/ocr/、/ja/ocr/）。 */
export const pathOf = (lang: Lang, topic: Topic = 'pdf') => paths[lang] + topicPaths[topic];

export const urlOf = (lang: Lang, topic: Topic = 'pdf') => ORIGIN + pathOf(lang, topic);

/** このサイトのページのアドレスか（最後の / がなくても、そうみなす）。 */
export const isPage = (pathname: string) => /^\/(ja(\/|$))?((terminal|ocr)\/?)?$/.test(pathname);

/** アドレスから決まる、ページの主題。 */
export const pathTopic = (pathname: string): Topic =>
  (/^(?:\/ja)?\/(terminal|ocr)(?:\/|$)/.exec(pathname)?.[1] as Topic | undefined) ?? 'pdf';

/** アドレスが言語を決めているとき、その言語。/ は、前に選んだ言語やブラウザの設定に合わせるので、決めない。 */
export const pathLang = (pathname: string): Lang | null => (/^\/ja(\/|$)/.test(pathname) ? 'ja' : null);

/** 最初の画面（道具）に付ける id。下の説明から「アプリに戻る」で戻る先 */
export const TOOL_ID = 'app';
