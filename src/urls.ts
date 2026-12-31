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

/** 言語ごとのページ。/ は英語（どの言語にも当てはまらない人にも見せるページ）、/ja/ は日本語。 */
export const paths: Record<Lang, string> = { en: '/', ja: '/ja/' };

export const urlOf = (lang: Lang) => ORIGIN + paths[lang];

/** アドレスが言語を決めているとき、その言語。/ は、前に選んだ言語やブラウザの設定に合わせるので、決めない。 */
export const pathLang = (pathname: string): Lang | null => (/^\/ja(\/|$)/.test(pathname) ? 'ja' : null);

/** 最初の画面（道具）に付ける id。下の説明から「アプリに戻る」で戻る先 */
export const TOOL_ID = 'app';
