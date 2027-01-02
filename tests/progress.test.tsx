// @vitest-environment happy-dom
/** 読み込みの進みぐあい：ファイルごとの割合の出し方と、画面に出るバー（行ごと・全体）。 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { ocrStatus, progressOf, shareOf } from '../src/process';
import type { LoadedFile, LoadStatus } from '../src/process';

/** 読み込みを、テストの側から 1 つずつ進められるようにする。 */
const jobs: { name: string; status: (status: LoadStatus) => void; finish: () => void; fail: () => void }[] = [];

vi.mock('../src/process', async (original) => ({
  ...(await original<typeof import('../src/process')>()),
  loadFile: (file: File, onStatus: (status: LoadStatus) => void) =>
    new Promise<LoadedFile>((resolve, reject) => {
      jobs.push({
        name: file.name,
        status: onStatus,
        finish: () => resolve({ name: file.name, kind: 'image', pages: [], ocrPages: 1 }),
        fail: () => reject(new Error('broken')),
      });
    }),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  jobs.length = 0;
});

describe('ファイルごとの進みぐあい', () => {
  it('始まる前と、どこまで進んだかが分からないあいだは、割合を出さない', () => {
    expect(progressOf(null)).toBeUndefined();
    expect(progressOf({ kind: 'reading', name: 'a.pdf' })).toBeUndefined();
    expect(progressOf({ kind: 'ocr', name: 'a.jpg' })).toBeUndefined();
    expect(progressOf({ kind: 'ocr', name: 'a.jpg', preparing: true })).toBeUndefined();
  });

  it('読み込みは済んだページの割合、準備はダウンロードの割合、文字認識は認識の割合', () => {
    expect(progressOf({ kind: 'reading', name: 'a.pdf', page: 3, total: 10 })).toBeCloseTo(0.3);
    expect(progressOf({ kind: 'ocr', name: 'a.jpg', preparing: true, download: 0.25 })).toBeCloseTo(0.25);
    expect(progressOf({ kind: 'ocr', name: 'a.jpg', ratio: 0.6 })).toBeCloseTo(0.6);
  });

  it('何ページも文字認識する PDF は、済んだページも数に入れて、ファイル全体での割合にする', () => {
    // 5 ページのうち 2 ページ目を半分まで → (1 + 0.5) / 5
    expect(progressOf({ kind: 'ocr', name: 'a.pdf', page: 4, index: 2, count: 5, ratio: 0.5 })).toBeCloseTo(0.3);
    // ページの認識を始めたところ（割合はまだ来ていない）でも、済んだページのぶんは進んでいる
    expect(progressOf({ kind: 'ocr', name: 'a.pdf', page: 6, index: 3, count: 5 })).toBeCloseTo(0.4);
  });
});

describe('全体の進みに数える、ファイルごとの割合', () => {
  it('認識用データのダウンロードは数えない。認識の途中に挟まっても、そこまでの進みは保つ', () => {
    expect(shareOf(null)).toBe(0);
    expect(shareOf({ kind: 'ocr', name: 'a.jpg', preparing: true, download: 0.9 })).toBe(0);
    expect(shareOf({ kind: 'ocr', name: 'a.jpg', ratio: 0.6 })).toBeCloseTo(0.6);
    expect(shareOf({ kind: 'ocr', name: 'a.jpg', ratio: 0.6, preparing: true, download: 0.1 })).toBeCloseTo(0.6);
  });

  it('PDF は、読み込みから文字認識へ移っても後戻りしない', () => {
    const steps: Parameters<typeof shareOf>[0][] = [
      { kind: 'reading', name: 'a.pdf' },
      { kind: 'reading', name: 'a.pdf', page: 1, total: 2 },
      { kind: 'reading', name: 'a.pdf', page: 2, total: 2 },
      { kind: 'ocr', name: 'a.pdf', page: 1, index: 1, count: 2 },
      { kind: 'ocr', name: 'a.pdf', page: 1, index: 1, count: 2, ratio: 0.5 },
      { kind: 'ocr', name: 'a.pdf', page: 2, index: 2, count: 2 },
      { kind: 'ocr', name: 'a.pdf', page: 2, index: 2, count: 2, ratio: 1 },
    ];
    const shares = steps.map(shareOf);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares[0]).toBe(0);
    expect(shares[2]).toBeCloseTo(0.1);
    expect(shares.at(-1)).toBeCloseTo(1);
  });
});

describe('文字認識からの知らせを、画面に出す形にする', () => {
  it('ダウンロードが済んだら「準備中」に戻す。認識の途中の準備では、そこまでの進みを持っておく', () => {
    const seen: LoadStatus[] = [];
    const report = ocrStatus({ kind: 'ocr', name: 'a.jpg' }, (status) => seen.push(status));
    report(0, 'preparing');
    report(0.4, 'loading model');
    report(1, 'loading model');
    report(0.25, 'recognizing text');
    report(0.5, 'loading model');
    expect(seen).toEqual([
      { kind: 'ocr', name: 'a.jpg', preparing: true },
      { kind: 'ocr', name: 'a.jpg', preparing: true, download: 0.4 },
      { kind: 'ocr', name: 'a.jpg', preparing: true },
      { kind: 'ocr', name: 'a.jpg', ratio: 0.25 },
      { kind: 'ocr', name: 'a.jpg', ratio: 0.25, preparing: true, download: 0.5 },
    ]);
  });
});

describe('画面に出るバー', () => {
  const image = (name: string) => new File(['x'], name, { type: 'image/png' });
  const add = async (...names: string[]) => {
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: names.map(image) } });
    });
  };
  const header = () => screen.getByRole('heading', { level: 2, name: 'Original' }).parentElement!.parentElement!;
  // 一覧の行（下の説明にも箇条書きがあるので、道具の中だけを見る）
  const rows = () => Array.from(document.querySelectorAll<HTMLElement>('main li'));

  it('読み込んでいる行に、進んだぶんのバーと数字が出る。工程が変わると、言葉も替わる', async () => {
    render(<App />);
    await add('a.png');
    const row = within(rows()[0]);
    // 始まったばかりで、どこまで進んだかはまだ分からない
    expect(row.getByRole('progressbar').getAttribute('aria-valuenow')).toBeNull();
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', preparing: true, download: 0.25 }));
    expect(row.getByRole('status').textContent).toBe('Downloading text-recognition data…');
    expect(row.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    expect(row.getByText('25%')).toBeTruthy();
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', ratio: 0.8 }));
    expect(row.getByRole('status').textContent).toBe('Recognizing text…');
    expect(row.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('80');
    await act(async () => jobs[0].finish());
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(row.getByText('Image · OCR')).toBeTruthy();
  });

  it('ファイルが 1 つのときも、全体の進みを「入力」の見出しの下の線に出す。済んだ数は出さない', async () => {
    render(<App />);
    await add('a.png');
    const total = () => within(header()).getByRole('progressbar');
    expect(total().getAttribute('aria-label')).toBe('0 of 1 file done');
    expect(total().getAttribute('aria-valuenow')).toBe('0');
    expect(within(header()).queryByText(/\d \/ \d/)).toBeNull();
    // 認識用データのダウンロードは、全体の進みに数えない（行のバーは、ダウンロードの進みを示す）
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', preparing: true, download: 0.25 }));
    expect(total().getAttribute('aria-valuenow')).toBe('0');
    expect(within(rows()[0]).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', ratio: 0.5 }));
    expect(total().getAttribute('aria-valuenow')).toBe('50');
    // 済んだら、バーは消える
    await act(async () => jobs[0].finish());
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('読めなかったファイルしかないときは、全体の進みを出さない', async () => {
    render(<App />);
    await add('a.png');
    await act(async () => jobs[0].fail());
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('ファイルが 2 つ以上あるときは、済んだ数と全体の進みを「入力」の見出しに出す', async () => {
    render(<App />);
    await add('a.png', 'b.png', 'c.png', 'd.png');
    const total = () => within(header()).getByRole('progressbar');
    expect(within(header()).getByText('0 / 4')).toBeTruthy();
    expect(total().getAttribute('aria-label')).toBe('0 of 4 files done');
    expect(total().getAttribute('aria-valuenow')).toBe('0');
    // バーが出るのは、いま読み込んでいる行だけ。残りは順番待ち
    expect(rows().map((row) => within(row).queryAllByRole('progressbar').length)).toEqual([1, 0, 0, 0]);
    // いま読み込んでいるファイルの進んだぶんも、全体に入る（4 つのうち 1 つ目が半分 → 12.5%）
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', ratio: 0.5 }));
    expect(total().getAttribute('aria-valuenow')).toBe('12.5');
    // 途中でデータを取りにいっても、認識が巻き戻っても、全体の進みは後戻りしない
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', ratio: 0.5, preparing: true, download: 0.9 }));
    expect(total().getAttribute('aria-valuenow')).toBe('12.5');
    await act(async () => jobs[0].status({ kind: 'ocr', name: 'a.png', ratio: 0.1 }));
    expect(total().getAttribute('aria-valuenow')).toBe('12.5');
    await act(async () => jobs[0].finish());
    expect(within(header()).getByText('1 / 4')).toBeTruthy();
    expect(total().getAttribute('aria-valuenow')).toBe('25');
    expect(rows().map((row) => within(row).queryAllByRole('progressbar').length)).toEqual([0, 1, 0, 0]);
    // 読めなかったファイルも、済んだものに数える
    await act(async () => jobs[1].fail());
    expect(within(header()).getByText('2 / 4')).toBeTruthy();
    await act(async () => jobs[2].finish());
    expect(within(header()).getByText('3 / 4')).toBeTruthy();
    // すべて済んだら、数もバーも消える
    await act(async () => jobs[3].finish());
    expect(within(header()).queryByText(/\d \/ \d/)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});
