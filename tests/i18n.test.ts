/** 画面の文言のうち、状況によって組み立てるもの（進みぐあい・件数）。 */
import { describe, expect, it } from 'vitest';
import { messages } from '../src/i18n';

const { en, ja } = messages;

describe('ファイルの行に出す進みぐあい', () => {
  it('始まる前は順番待ち', () => {
    expect(ja.progress(null)).toBe('待機中');
    expect(en.progress(null)).toBe('Waiting');
  });

  it('認識用データの準備とダウンロード', () => {
    const base = { kind: 'ocr', name: 'card.jpg' } as const;
    expect(ja.progress({ ...base, preparing: true })).toBe('文字認識の準備中…');
    // どこまで進んだかは、隣のバーと数字で示すので、文言には入れない
    expect(ja.progress({ ...base, preparing: true, download: 0.456 })).toBe('文字認識用のデータをダウンロード中…');
    expect(en.progress({ ...base, preparing: true })).toBe('Preparing text recognition…');
    expect(en.progress({ ...base, preparing: true, download: 0.456 })).toBe('Downloading text-recognition data…');
  });

  it('読み込みと文字認識は、どこまで進んだかを示す。ファイル名は行にあるので添えない', () => {
    expect(ja.progress({ kind: 'reading', name: 'a.pdf' })).toBe('読み込み中…');
    expect(ja.progress({ kind: 'reading', name: 'a.pdf', page: 3, total: 10 })).toBe('読み込み中…（3 / 10ページ）');
    expect(ja.progress({ kind: 'ocr', name: 'card.jpg', ratio: 0.5 })).toBe('文字認識中…');
    expect(ja.progress({ kind: 'ocr', name: 'a.pdf', page: 4, index: 2, count: 5, ratio: 0.5 })).toBe(
      '4ページ目を文字認識中…（2 / 5）',
    );
    expect(en.progress({ kind: 'reading', name: 'a.pdf', page: 3, total: 10 })).toBe('Reading… (page 3 of 10)');
    expect(en.progress({ kind: 'ocr', name: 'card.jpg', ratio: 0.5 })).toBe('Recognizing text…');
  });

  it('全体の進みは、済んだファイルの数で伝える', () => {
    expect(ja.overall(3, 8)).toBe('8件中3件完了');
    expect(en.overall(3, 8)).toBe('3 of 8 files done');
  });
});

describe('結果の件数', () => {
  it('つないだ改行や取り除いた行がないときは、その項目を出さない', () => {
    const none = { paragraphs: 8, chars: 112, joined: 0, removed: 0 };
    expect(ja.stats(none)).toBe('8段落 · 112文字');
    expect(en.stats(none)).toBe('8 paragraphs · 112 characters');
    expect(ja.stats({ ...none, joined: 21, removed: 2 })).toBe(
      '8段落 · 112文字 · 改行を21か所つなぎました · ヘッダー・ページ番号を2行取り除きました',
    );
    expect(en.stats({ ...none, joined: 1 })).toBe('8 paragraphs · 112 characters · 1 line break joined');
  });
});
