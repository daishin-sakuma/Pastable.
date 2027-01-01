// @vitest-environment happy-dom
/**
 * 利用状況の計測（Google Analytics）：どこで・いつ計測するか、同意の案内、設定のスイッチ、送る中身。
 * Google のスクリプトは読み込まず、スクリプトに渡すはずの内容（window.dataLayer）を調べる。
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 測定 ID は、テストごとに入れ替える（空なら、計測に関するものは何も出ない）
const config = vi.hoisted(() => ({ id: '' }));
vi.mock('../src/urls', async (original) => {
  const urls = await original<typeof import('../src/urls')>();
  return {
    ...urls,
    get ANALYTICS_ID() {
      return config.id;
    },
  };
});

import {
  available,
  CHOICE_KEY,
  CONSENT_REGIONS,
  CONSENT_ZONES,
  faqOf,
  needsConsent,
  REFERRER_KEY,
  resetAnalytics,
  setAnalytics,
  startAnalytics,
  track,
} from '../src/analytics';
import App from '../src/App';
import { pages } from '../src/entry-server';
import { messages } from '../src/i18n';
import { structuredData } from '../src/seo';

const ID = 'G-TEST000000';
const PRODUCTION = 'https://prorsus.vercel.app/';
const happy = (window as unknown as { happyDOM: { setURL(url: string): void; settings: Record<string, unknown> } })
  .happyDOM;
const home = location.href;

/** ブラウザのタイムゾーン（どの地域から開いたかの手がかり）を決める。 */
const zone = (timeZone: string) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);

/** Google のスクリプトに渡した内容。 */
const sent = () => (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
const events = () =>
  sent()
    .filter(([command]) => command === 'event')
    .map(([, name, params]) => [name, params]);
const scripts = () =>
  Array.from(document.head.querySelectorAll('script')).filter((script) => script.src.includes('googletagmanager'));

beforeEach(() => {
  // テストでは、Google のスクリプトを実際には取りにいかない
  happy.settings.disableJavaScriptFileLoading = true;
  happy.settings.handleDisabledFileLoadingAsSuccess = true;
  config.id = ID;
  happy.setURL(PRODUCTION);
  zone('Asia/Tokyo');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetAnalytics();
  for (const script of scripts()) script.remove();
  delete window.dataLayer;
  localStorage.clear();
  sessionStorage.clear();
  for (const name of ['_ga', '_ga_TEST000000', 'other']) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
  happy.setURL(home);
});

describe('同意を得てから計測する地域', () => {
  it('ヨーロッパと、地域が分からないときは、同意を得てから。ほかは、はじめから計測する', () => {
    for (const name of [
      'Europe/Paris',
      'Europe/London',
      'Europe/Zurich',
      'Atlantic/Reykjavik',
      'Atlantic/Canary',
      'Asia/Nicosia',
      'Indian/Reunion',
      'America/St_Barthelemy',
      'Pacific/Noumea',
      'UTC',
      'Etc/UTC',
    ]) {
      expect(CONSENT_ZONES.test(name), name).toBe(true);
    }
    for (const name of ['Asia/Tokyo', 'America/New_York', 'Australia/Sydney', 'Atlantic/Bermuda', 'Asia/Seoul', 'Pacific/Auckland']) {
      expect(CONSENT_ZONES.test(name), name).toBe(false);
    }
    zone('Europe/Berlin');
    expect(needsConsent()).toBe(true);
    zone('Asia/Tokyo');
    expect(needsConsent()).toBe(false);
    zone('');
    expect(needsConsent()).toBe(true);
  });

  it('index.html の先頭のスクリプトも、同じ式で地域を見分ける', () => {
    expect(readFileSync('index.html', 'utf8').replace(/\s+/g, '')).toContain(`/${CONSENT_ZONES.source}/.test(zone`);
  });
});

describe('計測する場所', () => {
  it('測定 ID が空なら、何も送らない', () => {
    config.id = '';
    expect(available()).toBe(false);
    startAnalytics();
    setAnalytics(true);
    track('copy_output');
    expect(window.dataLayer).toBeUndefined();
    expect(scripts()).toHaveLength(0);
    expect(localStorage.getItem(CHOICE_KEY)).toBeNull();
  });

  it('本番の URL でなければ、何も送らない（開発中や、ほかの場所に置いた複製）', () => {
    for (const url of ['http://localhost:5173/', 'https://pastable-fork.vercel.app/', 'https://example.com/ja/']) {
      happy.setURL(url);
      expect(available(), url).toBe(false);
      startAnalytics();
      track('copy_output');
      expect(window.dataLayer, url).toBeUndefined();
      expect(scripts(), url).toHaveLength(0);
    }
  });

  it('本番の URL では、ページを開くと計測を始める。広告のための保存や送信は使わない', () => {
    expect(available()).toBe(true);
    startAnalytics();
    window.dispatchEvent(new Event('load'));
    const [regional, consent, js, setup] = sent();
    const ads = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
    // タイムゾーンからは同意の要らない地域に見えても、接続元がヨーロッパなら、Cookie を使わない
    expect(regional).toEqual(['consent', 'default', { ...ads, analytics_storage: 'denied', region: CONSENT_REGIONS }]);
    for (const code of ['DE', 'FR', 'IE', 'NO', 'IS', 'GB', 'CH', 'RE']) expect(CONSENT_REGIONS).toContain(code);
    for (const code of ['JP', 'US', 'KR', 'AU']) expect(CONSENT_REGIONS).not.toContain(code);
    expect(consent).toEqual(['consent', 'default', { ...ads, analytics_storage: 'granted' }]);
    expect(js[0]).toBe('js');
    expect(setup).toEqual(['config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false }]);
    expect(scripts().map((script) => script.src)).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`]);
    // 何度呼んでも、始めるのは 1 度だけ
    startAnalytics();
    expect(sent()).toHaveLength(4);
    expect(scripts()).toHaveLength(1);
  });

  it('/ から /ja/ へ送られてきたときは、送られる前の参照元を伝える', () => {
    sessionStorage.setItem(REFERRER_KEY, 'https://www.google.com/');
    happy.setURL(`${PRODUCTION}ja/`);
    startAnalytics();
    expect(sent()[3][2]).toMatchObject({ page_referrer: 'https://www.google.com/' });
    expect(sessionStorage.getItem(REFERRER_KEY)).toBeNull();
  });
});

describe('同意', () => {
  it('ヨーロッパでは、許可するまで Google のスクリプトを読み込まず、何も送らない', () => {
    zone('Europe/Berlin');
    startAnalytics();
    track('copy_output');
    window.dispatchEvent(new Event('load'));
    expect(window.dataLayer).toBeUndefined();
    expect(scripts()).toHaveLength(0);

    setAnalytics(true);
    expect(localStorage.getItem(CHOICE_KEY)).toBe('granted');
    // 明示の許可があるので、地域による制限は付けない
    expect(sent().map(([command]) => command)).toEqual(['consent', 'js', 'config']);
    expect(sent()[0][2]).toMatchObject({ analytics_storage: 'granted' });
    expect(sent()[0][2]).not.toHaveProperty('region');
    expect(scripts()).toHaveLength(1);
    track('copy_output', { source: 'text', edited: false });
    expect(events()).toEqual([['copy_output', { source: 'text', edited: false }]]);
  });

  it('選んだ結果は、次に開いたときも引き継ぐ', () => {
    zone('Europe/Berlin');
    localStorage.setItem(CHOICE_KEY, 'granted');
    startAnalytics();
    expect(scripts()).toHaveLength(1);

    resetAnalytics();
    for (const script of scripts()) script.remove();
    delete window.dataLayer;
    zone('Asia/Tokyo');
    localStorage.setItem(CHOICE_KEY, 'denied');
    startAnalytics();
    expect(window.dataLayer).toBeUndefined();
    expect(scripts()).toHaveLength(0);
  });

  it('止めると、それ以降は送らず、Google Analytics の Cookie も消す', () => {
    startAnalytics();
    document.cookie = '_ga=GA1.1.1.1; path=/';
    document.cookie = '_ga_TEST000000=GS1.1.1; path=/';
    document.cookie = 'other=1; path=/';
    setAnalytics(false);
    expect(localStorage.getItem(CHOICE_KEY)).toBe('denied');
    expect(window[`ga-disable-${ID}`]).toBe(true);
    expect(sent().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    expect(document.cookie).toBe('other=1');
    const before = sent().length;
    track('copy_output');
    expect(sent()).toHaveLength(before);

    // もう一度入れると、また送る（スクリプトを読み込み直しはしない）
    setAnalytics(true);
    expect(window[`ga-disable-${ID}`]).toBe(false);
    expect(sent().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
    track('use_sample');
    expect(events()).toEqual([['use_sample', {}]]);
    expect(scripts()).toHaveLength(1);
  });
});

describe('画面', () => {
  const banner = () => screen.queryByRole('region', { name: 'Usage statistics' });
  const openSettings = () => fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const toggle = () => screen.queryByRole('switch', { name: 'Send usage statistics' });

  it('ヨーロッパでは、はじめに同意を尋ねる。許可しなければ、何も送らない', () => {
    zone('Europe/Paris');
    startAnalytics();
    render(<App />);
    const buttons = within(banner()!).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Decline', 'Allow']);
    expect(banner()!.textContent).toContain('Google Analytics');
    fireEvent.click(buttons[0]);
    expect(banner()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sample' }));
    expect(window.dataLayer).toBeUndefined();
    expect(scripts()).toHaveLength(0);
    // 選んだあとは、設定のスイッチで変えられる
    openSettings();
    expect(toggle()!.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle()!);
    expect(toggle()!.getAttribute('aria-checked')).toBe('true');
    expect(scripts()).toHaveLength(1);
  });

  it('許可すると、案内が消えて計測が始まる。次に開いたときは、もう尋ねない', () => {
    zone('Europe/Paris');
    startAnalytics();
    const first = render(<App />);
    fireEvent.click(within(banner()!).getByRole('button', { name: 'Allow' }));
    expect(banner()).toBeNull();
    expect(scripts()).toHaveLength(1);
    first.unmount();
    resetAnalytics();
    render(<App />);
    expect(banner()).toBeNull();
  });

  it('日本語の画面では、案内も設定も日本語で出す', () => {
    zone('Europe/Paris');
    happy.setURL(`${PRODUCTION}ja/`);
    render(<App />);
    const region = screen.getByRole('region', { name: '利用状況の送信' });
    expect(
      within(region)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['許可しない', '許可する']);
    fireEvent.click(screen.getByRole('button', { name: '設定' }));
    expect(screen.getByRole('switch', { name: '利用状況を送信する' })).toBeTruthy();
  });

  it('ほかの地域では尋ねず、はじめから計測する。設定のスイッチで止められる', () => {
    startAnalytics();
    render(<App />);
    expect(banner()).toBeNull();
    openSettings();
    expect(toggle()!.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle()!);
    expect(toggle()!.getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem(CHOICE_KEY)).toBe('denied');
    expect(window[`ga-disable-${ID}`]).toBe(true);
  });

  it('計測を使えないページ（測定 ID がない、本番の URL でない）では、案内もスイッチも出さない', () => {
    zone('Europe/Paris');
    happy.setURL('http://localhost:5173/');
    const local = render(<App />);
    expect(banner()).toBeNull();
    openSettings();
    expect(toggle()).toBeNull();
    expect(screen.queryByText('Privacy')).toBeNull();
    local.unmount();

    config.id = '';
    happy.setURL(PRODUCTION);
    render(<App />);
    expect(banner()).toBeNull();
    openSettings();
    expect(toggle()).toBeNull();
  });

  it('書き出した HTML には、案内を入れない（開いた人の地域と選択で決まるため）', () => {
    for (const { body } of pages()) {
      expect(body).not.toContain(messages.en.consent.body);
      expect(body).not.toContain(messages.ja.consent.body);
    }
  });
});

describe('送る中身', () => {
  const file = (name: string, type: string, body = 'x') => new File([body], name, { type });
  const input = () => document.querySelector('input[type=file]') as HTMLInputElement;

  it('操作の名前と、数・種類だけを送る。ファイル名や文章は送らない', async () => {
    startAnalytics();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sample' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(events()).toHaveLength(2));
    expect(events()).toEqual([
      ['use_sample', {}],
      ['copy_output', { source: 'text', edited: false }],
    ]);

    await act(async () => {
      fireEvent.change(input(), {
        target: {
          files: [
            file('secret-plan.txt', 'text/plain', 'Confidential words\nthat stay here.'),
            file('archive.zip', 'application/zip'),
          ],
        },
      });
    });
    await waitFor(() => expect(events().map(([name]) => name)).toContain('file_loaded'));
    expect(events().slice(2)).toEqual([
      [
        'add_files',
        { method: 'picker', file_count: 2, pdf_count: 0, image_count: 0, text_count: 1, unsupported_count: 1 },
      ],
      ['file_loaded', { file_kind: 'text', ocr: false }],
    ]);

    // 出力を手で直してからコピーすると、そのことだけが分かる
    const output = document.querySelector('textarea[aria-label="Cleaned-up text"]') as HTMLTextAreaElement;
    fireEvent.change(output, { target: { value: 'Edited by hand' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(events().at(-1)).toEqual(['copy_output', { source: 'files', edited: true }]));

    const everything = JSON.stringify(sent());
    for (const secret of ['secret-plan', 'archive', 'Confidential', 'Edited by hand', 'PDFの文章']) {
      expect(everything).not.toContain(secret);
    }
  });

  it('貼り付けた文章は、貼り付けたことだけを数える', () => {
    startAnalytics();
    render(<App />);
    const data = { files: [], getData: (type: string) => (type === 'text/plain' ? 'Pasted private text' : '') };
    fireEvent.paste(document.body, { clipboardData: data });
    expect(events()).toEqual([['paste_text', {}]]);
    expect(JSON.stringify(sent())).not.toContain('Pasted private text');
  });
});

describe('よくある質問', () => {
  it('計測しているときは、そのことを書いた項目を、画面と構造化データの両方に足す', () => {
    for (const lang of ['en', 'ja'] as const) {
      const t = messages[lang];
      const [question, answer] = t.about.analytics;
      expect(faqOf(t)).toEqual([...t.about.faq, t.about.analytics]);
      expect(answer).toContain('Google Analytics');
      const page = pages().find((entry) => entry.lang === lang)!;
      expect(page.body).toContain(question);
      const graph = structuredData(lang, '0.0.0')['@graph'];
      const faq = graph.find((node) => node['@type'] === 'FAQPage') as unknown as { mainEntity: { name: string }[] };
      expect(faq.mainEntity.at(-1)?.name).toBe(question);
    }
  });

  it('測定 ID が空なら、その項目は出さない', () => {
    config.id = '';
    for (const lang of ['en', 'ja'] as const) {
      const t = messages[lang];
      expect(faqOf(t)).toEqual(t.about.faq);
      expect(pages().find((entry) => entry.lang === lang)!.body).not.toContain(t.about.analytics[0]);
    }
  });
});
