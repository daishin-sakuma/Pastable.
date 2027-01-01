/**
 * アクセス解析（Google Analytics 4）。訪問の数と、どの操作が使われているかを数える。
 * 送るのは、ページの表示と、操作の名前・回数・ファイルの種類だけ。ファイル名、ファイルの中身、文章は送らない。
 * ページの場所は、このサイトのページのパスと、広告や共有の印（utm_…）だけにして送る。参照元は、どのサイトから来たかだけを送る。
 * Google のスクリプトは、アドレス欄のアドレスをそのまま送るので、計測を始める前に、アドレス欄からほかのクエリを取り除く。
 *
 * - 本番の URL（src/urls.ts の ORIGIN）で開いたときだけ動く。開発中や、ほかの場所に置いた複製では何も送らない。
 * - ヨーロッパでは、同意があるまで Google のスクリプトを読み込まず、何も送らない（同意は画面の下の案内で尋ねる）。
 * - ほかの地域では、はじめから計測する。どの地域でも、設定で入・切を変えられる。
 */
import { useSyncExternalStore } from 'react';
import type { Messages } from './i18n';
import { ANALYTICS_ID, isPage, ORIGIN } from './urls';

/** 計測する・しないの選択を覚えておく場所。 */
export const CHOICE_KEY = 'pastable:analytics';
/** / から /ja/ へ送る前の、もとの参照元を一時的に置く場所（index.html の先頭のスクリプトが入れる）。 */
export const REFERRER_KEY = 'pastable:referrer';

/**
 * 同意を得てから計測する地域の、タイムゾーンの名前。EU・EEA・英国・スイスと、その海外の地域
 * （EU の域外でも、フランスの個人情報の法律が及ぶ海外の地域を含む）。
 * 地域が分からないとき（UTC にしてあるブラウザなど）も、同意を得てからにする。
 * index.html の先頭のスクリプトも、同じ式を使っている。
 */
export const CONSENT_ZONES =
  /^(Europe\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Arctic\/Longyearbyen|Asia\/(Nicosia|Famagusta)|Indian\/(Reunion|Mayotte)|America\/(Guadeloupe|Martinique|Cayenne|Marigot|St_Barthelemy|Miquelon)|Pacific\/(Noumea|Tahiti|Marquesas|Gambier|Wallis)|Etc\/|UTC$|GMT$)/;

/**
 * 同意を得てから Cookie を使う国と地域（ISO 3166）。EU・EEA・英国・スイスと、その海外の地域。
 * 上のタイムゾーンで同意を尋ねる地域は、ここにも入れる。
 * タイムゾーンは、実際にいる場所と合わないことがある（旅行中、端末の設定など）。
 * それに備えて、Google の側が接続元から見分ける地域でも、明示の許可がなければ Cookie を使わないようにする。
 */
export const CONSENT_REGIONS = [
  ...['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU'],
  ...['MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'],
  ...['GP', 'MQ', 'GF', 'RE', 'YT', 'MF', 'BL', 'PM', 'NC', 'PF', 'WF'],
  ...['AX', 'FO', 'SJ', 'GI', 'GG', 'JE', 'IM'],
];

type Choice = 'granted' | 'denied';
/** on：計測している。off：計測していない。ask：同意を尋ねているところ（計測していない）。 */
export type AnalyticsState = 'on' | 'off' | 'ask';

type Param = string | number | boolean;

declare global {
  interface Window {
    dataLayer?: unknown[];
    [disable: `ga-disable-${string}`]: boolean | undefined;
  }
}

/** このページで計測を使えるか。測定 ID があり、本番の URL で開いているとき。 */
export function available(): boolean {
  if (!ANALYTICS_ID || typeof location === 'undefined') return false;
  return location.origin === ORIGIN;
}

/** 同意を得てから計測する地域か。 */
export function needsConsent(): boolean {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !zone || CONSENT_ZONES.test(zone);
  } catch {
    return true;
  }
}

function stored(): Choice | null {
  try {
    const value = localStorage.getItem(CHOICE_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

let choice: Choice | null | undefined;
let started = false;
/** Google のスクリプトを読み込んだか */
let injected = false;
/** ほかのタブでの選択を見ているか */
let watching = false;
const listeners = new Set<() => void>();

function current(): AnalyticsState {
  if (!available()) return 'off';
  if (choice === undefined) choice = stored();
  if (choice) return choice === 'granted' ? 'on' : 'off';
  return needsConsent() ? 'ask' : 'on';
}

// Google のスクリプトは、配列ではなく arguments そのものを受け取る
function gtag(..._args: unknown[]): void;
function gtag() {
  (window.dataLayer ??= []).push(arguments);
}

/** / から /ja/ へ送られてきたとき、送られる前の参照元。使ったら消す。 */
function redirectedFrom(): string | null {
  try {
    const value = sessionStorage.getItem(REFERRER_KEY);
    sessionStorage.removeItem(REFERRER_KEY);
    return value;
  } catch {
    return null;
  }
}

/** 参照元のうち、どのサイトから来たかだけを残す（そのサイトの中のページの場所や、検索の語は送らない）。 */
export function siteOf(referrer: string): string {
  try {
    const { protocol, host } = new URL(referrer);
    return host ? `${protocol}//${host}/` : '';
  } catch {
    return '';
  }
}

/** 広告や共有の印。どこから来たかを数えるために、これだけは残す */
const CAMPAIGN = /^utm_(source|medium|campaign|term|content|id)$/;

/** クエリのうち、広告や共有の印だけを残したもの（? から。残すものがなければ空）。 */
function campaignOf(search: string): string {
  const query = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) if (CAMPAIGN.test(key)) query.append(key, value);
  const kept = query.toString();
  return kept ? `?${kept}` : '';
}

/**
 * 計測に送る、ページの場所。このサイトのページのパスと、広告や共有の印（utm_…）だけにする。
 * ほかのクエリや # から後ろは、何が入っているか分からないので、送らない。
 */
export function pageLocation(pathname: string, search: string): string {
  return ORIGIN + (isPage(pathname) ? pathname : '/') + campaignOf(search);
}

/** ページの中の場所を指すだけの #（#app など）。それ以外の # から後ろは、何が入っているか分からない */
const ANCHOR = /^#[A-Za-z][\w-]{0,31}$/;

/**
 * アドレス欄から、広告や共有の印のほかのクエリと、ページの中の場所を指すのでない # から後ろを取り除く。
 * Google のスクリプトは、ページの表示も、そのあとの操作も、アドレス欄のアドレスを付けて送る
 * （ページの側から config で場所を渡しても、使われない。実際の通信で確かめた）。送らせないには、アドレス欄に置かないこと。
 * 取り除けたら true。
 */
function tidyAddress(): boolean {
  const { pathname, search, hash } = location;
  const tidy = pathname + campaignOf(search) + (ANCHOR.test(hash) ? hash : '');
  if (tidy === pathname + search + hash) return true;
  try {
    history.replaceState(history.state, '', tidy);
    return location.search === campaignOf(search);
  } catch {
    return false;
  }
}

/** Google のスクリプトを読み込む。ページの読み込みが済むのを待っているあいだに計測を切られていたら、取りにいかない。 */
function inject() {
  if (injected || current() !== 'on') return;
  injected = true;
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ANALYTICS_ID}`;
  document.head.append(script);
}

/** Google のスクリプトは、ページの読み込みが済んでから取りにいく（最初の表示を遅らせないため）。 */
function injectWhenLoaded() {
  if (document.readyState === 'complete') inject();
  else window.addEventListener('load', inject, { once: true });
}

/** 計測を始める。 */
function begin() {
  window[`ga-disable-${ANALYTICS_ID}`] = false;
  if (started) {
    gtag('consent', 'update', { analytics_storage: 'granted' });
    // 読み込みの前に切られて、スクリプトを取りにいかなかったときは、ここで取りにいく
    injectWhenLoaded();
    return;
  }
  started = true;
  // 広告のための保存や送信は、どれも使わない
  const ads = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
  // 明示の許可がないまま計測を始めるとき（タイムゾーンからは、同意の要らない地域に見えたとき）：
  // 接続元が同意の要る地域なら、Cookie を使わない。地域ごとの指定は、全体の指定より優先される
  if (choice !== 'granted')
    gtag('consent', 'default', { ...ads, analytics_storage: 'denied', region: CONSENT_REGIONS });
  gtag('consent', 'default', { ...ads, analytics_storage: 'granted' });
  const tidied = tidyAddress();
  const signals = { allow_google_signals: false, allow_ad_personalization_signals: false };
  // 参照元などは、js より前に set で渡す。Google のスクリプトは、読み込まれたときに自分で設定を済ませて最初の表示を送り、
  // ページの側の config に書いた指定は使わない（実際の通信で確かめた）。js より前に set した値は、最初の表示から効く。
  // 参照元：/ から /ja/ へ送られてきたときは、送られる前の参照元（なければ、参照元なし）。そうでなければ、このページの参照元
  gtag('set', {
    ...signals,
    page_referrer: siteOf(redirectedFrom() ?? document.referrer),
    // アドレス欄を書き換えられなかったときは、送る場所を決めておく（ページを移っても変わらなくなるが、クエリは送らない）
    ...(tidied ? {} : { page_location: pageLocation(location.pathname, location.search) }),
  });
  gtag('js', new Date());
  gtag('config', ANALYTICS_ID, signals);
  injectWhenLoaded();
}

/** 計測を止める。これ以降は何も送らず、Google Analytics が置いた Cookie も消す。 */
function stop() {
  window[`ga-disable-${ANALYTICS_ID}`] = true;
  if (started) gtag('consent', 'update', { analytics_storage: 'denied' });
  try {
    const names = document.cookie.split(';').map((pair) => pair.split('=')[0].trim());
    for (const name of names.filter((name) => /^_ga(_|$)/.test(name))) {
      for (const domain of ['', `; domain=${location.hostname}`, `; domain=.${location.hostname}`]) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
      }
    }
  } catch {
    // 消せなくても、送信は止まっている
  }
}

/**
 * ほかのタブで計測する・しないを選んだとき、このタブもそれに合わせる
 * （あるタブで止めたのに、開いたままのほかのタブが送り続けることのないように）。
 */
function followOtherTabs(event: StorageEvent) {
  // key が null なのは、保存してあるものをまとめて消したとき
  if ((event.key !== null && event.key !== CHOICE_KEY) || !available()) return;
  const next = stored();
  if (next === choice) return;
  choice = next;
  if (current() === 'on') begin();
  else stop();
  for (const listener of listeners) listener();
}

/** ページを開いたときに 1 度呼ぶ。計測してよい状態なら、始める。 */
export function startAnalytics() {
  if (available() && !watching) {
    watching = true;
    window.addEventListener('storage', followOtherTabs);
  }
  if (!started && current() === 'on') begin();
  // 計測しないときは、/ から /ja/ へ送る前に置いた参照元が残っていても、使わずに消す
  else if (!started) redirectedFrom();
}

/** 計測する・しないを選ぶ（同意の案内と、設定のスイッチから）。選んだ結果は、次に開いたときも引き継ぐ。 */
export function setAnalytics(on: boolean) {
  if (!available()) return;
  choice = on ? 'granted' : 'denied';
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    // 保存できなくても、このページを開いているあいだは選んだとおりになる
  }
  if (on) begin();
  else stop();
  for (const listener of listeners) listener();
}

/** 操作を 1 回数える。計測していないときは何もしない。名前と、数や種類だけを渡す（ファイル名や文章は渡さない）。 */
export function track(name: string, params: Record<string, Param> = {}) {
  if (!started || current() !== 'on') return;
  gtag('event', name, params);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** いまの計測の状態。書き出した HTML を引き継ぐあいだは off として扱い、そのあとで実際の状態に合わせる。 */
export function useAnalytics(): AnalyticsState {
  return useSyncExternalStore(subscribe, current, () => 'off' as const);
}

/** 画面と構造化データに出す「よくある質問」。計測しているときは、そのことを書いた項目を足す。 */
export const faqOf = (t: Messages): [question: string, answer: string][] =>
  ANALYTICS_ID ? [...t.about.faq, t.about.analytics] : t.about.faq;

/** テスト用：覚えている状態を捨てて、はじめから決め直す。 */
export function resetAnalytics() {
  choice = undefined;
  started = false;
  injected = false;
  if (watching) window.removeEventListener('storage', followOtherTabs);
  watching = false;
  window.removeEventListener('load', inject);
  listeners.clear();
}
