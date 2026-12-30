/** 画面の文言のうち、状況によって組み立てるもの（進みぐあい・件数）。 */
import { describe, expect, it } from 'vitest';
import { messages } from '../src/i18n';

const { en, ja } = messages;

describe('進みぐあいの表示', () => {
  it('認識用データの準備とダウンロードは、ファイル名を添えずに短く示す', () => {
    const base = { kind: 'ocr', name: 'card.jpg' } as const;
    expect(ja.status({ ...base, preparing: true })).toBe('文字認識の準備中…');
    expect(ja.status({ ...base, preparing: true, download: 0.456 })).toBe('文字認識用のデータをダウンロード中… 46%');
    expect(en.status({ ...base, preparing: true })).toBe('Preparing text recognition…');
    expect(en.status({ ...base, preparing: true, download: 0.456 })).toBe('Downloading text-recognition data… 46%');
  });

  it('読み込みと文字認識は、どのファイルのどこまで進んだかを示す', () => {
    expect(ja.status(null)).toBe('読み込み中…');
    expect(ja.status({ kind: 'reading', name: 'a.pdf', page: 3, total: 10 })).toBe('a.pdf を読み込み中…（3 / 10 ページ）');
    expect(ja.status({ kind: 'ocr', name: 'card.jpg', ratio: 0.5 })).toBe('card.jpg を文字認識中… 50%');
    expect(ja.status({ kind: 'ocr', name: 'a.pdf', page: 4, index: 2, count: 5, ratio: 0.5 })).toBe(
      'a.pdf の 4 ページ目を文字認識中…（2 / 5） 50%',
    );
    expect(en.status({ kind: 'reading', name: 'a.pdf', page: 3, total: 10 })).toBe('Reading a.pdf… (page 3 of 10)');
    expect(en.status({ kind: 'ocr', name: 'card.jpg', ratio: 0.5 })).toBe('Recognizing text in card.jpg… 50%');
  });
});

describe('結果の件数', () => {
  it('つないだ改行や取り除いた行がないときは、その項目を出さない', () => {
    const none = { paragraphs: 8, chars: 112, joined: 0, removed: 0 };
    expect(ja.stats(none)).toBe('8 段落 · 112 文字');
    expect(en.stats(none)).toBe('8 paragraphs · 112 characters');
    expect(ja.stats({ ...none, joined: 21, removed: 2 })).toBe(
      '8 段落 · 112 文字 · 改行を 21 か所つなぎました · ヘッダー・ページ番号を 2 行取り除きました',
    );
    expect(en.stats({ ...none, joined: 1 })).toBe('8 paragraphs · 112 characters · 1 line break joined');
  });
});
