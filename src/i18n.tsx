/** 画面の文言（英語・日本語）と、表示する言語の切り替え。 */
import { createContext, useContext, useEffect, useState } from 'react';
import type { LoadedFile, LoadStatus } from './process';

export type Lang = 'en' | 'ja';

/** ファイルを読み込めなかった理由。表示するときに、その時点の言語の文面にする。 */
export type LoadFailure =
  | { kind: 'unsupported-type' }
  | { kind: 'password' | 'image' | 'format' | 'damaged'; name: string };

const num = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

const en = {
  title: 'Pastable — Clean text from PDFs and images',
  description:
    'Copy text from PDFs and images without the stray line breaks and spaces left by page layout. Paragraphs, blank lines and indents stay. Everything runs in your browser.',
  tagline: 'Copy text from PDFs and images without stray line breaks or spaces.',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  language: 'Language',
  original: 'Original',
  cleaned: 'Cleaned up',
  originalLabel: 'Original text',
  cleanedLabel: 'Cleaned-up text',
  sample: 'Sample',
  clear: 'Clear',
  choose: 'Add files',
  copy: 'Copy',
  copied: 'Copied',
  remove: (name: string) => `Remove ${name}`,
  reorder: (name: string) => `Reorder ${name}`,
  reorderHelp:
    'Press Space or Enter to pick up the file, use the arrow keys to move it, and press Space or Enter again to drop it. Press Escape to cancel.',
  reorderPicked: (name: string, position: number, total: number) =>
    `Picked up ${name}. Position ${position} of ${total}.`,
  reorderMoved: (name: string, position: number, total: number) => `${name} is at position ${position} of ${total}.`,
  reorderDropped: (name: string, position: number, total: number) =>
    `Dropped ${name} at position ${position} of ${total}.`,
  reorderCancelled: (name: string) => `Cancelled. ${name} is back where it was.`,
  originalImage: (name: string) => `Original image: ${name}`,
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  inputPlaceholder: 'Drop a PDF or image, or paste text.',
  outputPlaceholder: 'Cleaned-up text appears here. You can edit it before copying.',
  moreFiles: 'You can keep adding files.',
  dropOverlay: 'Drop to add',
  options: 'Settings',
  sectionCleanup: 'Cleanup',
  sectionDisplay: 'Display',
  keepIndent: 'Keep indents',
  keepBlankLines: 'Keep blank lines',
  stripHeaderFooter: 'Remove headers and page numbers',
  dehyphenate: 'Rejoin words split across lines',
  cjkSpaces: 'Spaces between Japanese characters',
  cjkSmart: 'Auto',
  cjkRemove: 'Remove',
  cjkKeep: 'Keep',
  cjkHint: {
    smart: 'Removes only spaces left by page layout.',
    remove: 'Removes all of these spaces.',
    keep: 'Leaves every space as it is.',
  },
  licenses: 'Licenses',
  licensesIntro: 'Pastable is open source under the MIT License. It uses the software and fonts listed below.',
  thirdParty: 'Third-party software and fonts',
  fullTextBefore: 'Every bundled package and the full license texts are listed in ',
  fullTextAfter: '.',
  close: 'Close',
  stats: (s: { paragraphs: number; chars: number; joined: number; removed: number }) =>
    [
      plural(s.paragraphs, 'paragraph'),
      plural(s.chars, 'character'),
      s.joined ? `${plural(s.joined, 'line break')} joined` : '',
      s.removed ? `${plural(s.removed, 'header or page-number line')} removed` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  fileInfo: (f: LoadedFile) => {
    if (f.kind === 'text') return 'Text';
    if (f.kind === 'image') return 'Image · OCR';
    const pages = plural(f.pages.length, 'page');
    if (f.ocrPages === 0) return pages;
    if (f.ocrPages === f.pages.length) return `${pages} · OCR`;
    return `${pages} · ${num(f.ocrPages)} via OCR`;
  },
  /** ファイルの行に出す進みぐあい。まだ始まっていなければ順番待ち。 */
  progress: (s: LoadStatus | null) => {
    if (!s) return 'Waiting';
    if (s.kind === 'reading') return s.total ? `Reading… (page ${s.page} of ${s.total})` : 'Reading…';
    if (s.preparing) {
      return s.download === undefined
        ? 'Preparing text recognition…'
        : `Downloading text-recognition data… ${percent(s.download)}`;
    }
    const label = s.page ? `Recognizing text on page ${s.page}… (${s.index} of ${s.count})` : 'Recognizing text…';
    return s.ratio === undefined ? label : `${label} ${percent(s.ratio)}`;
  },
  failure: (f: LoadFailure) => {
    switch (f.kind) {
      case 'unsupported-type':
        return 'This file type isn’t supported. Use a PDF, an image or a text file.';
      case 'password':
        return `${f.name} is password-protected and can’t be opened.`;
      case 'image':
        return `Couldn’t open ${f.name}. Try converting it to PNG or JPEG.`;
      case 'format':
        return `${f.name} isn’t a supported format. Use a PDF, an image or a text file.`;
      case 'damaged':
        return `Couldn’t read ${f.name}. The file may be damaged.`;
    }
  },
};

export type Messages = typeof en;

const ja: Messages = {
  title: 'Pastable — PDF・画像の文章を貼り付けやすく',
  description:
    'PDF や画像の文章から、紙面の都合で入った改行や空白を取り除きます。段落・空行・字下げはそのまま残ります。処理はすべてブラウザの中で行います。',
  tagline: 'PDF や画像の文章から、余計な改行や空白を取り除きます。',
  theme: 'テーマ',
  light: 'ライト',
  dark: 'ダーク',
  system: 'システム',
  language: '言語',
  original: '入力',
  cleaned: '出力',
  originalLabel: '入力',
  cleanedLabel: '出力',
  sample: 'サンプル',
  clear: 'クリア',
  choose: 'ファイルを追加',
  copy: 'コピー',
  copied: 'コピーしました',
  remove: (name) => `${name} を削除`,
  reorder: (name) => `${name} を並べ替え`,
  reorderHelp:
    'スペースか Enter でファイルをつかみ、矢印キーで動かし、もう一度スペースか Enter で置きます。Esc で取り消します。',
  reorderPicked: (name, position, total) => `${name} をつかみました。${total} 個中 ${position} 番目です。`,
  reorderMoved: (name, position, total) => `${name} は ${total} 個中 ${position} 番目です。`,
  reorderDropped: (name, position, total) => `${name} を ${total} 個中 ${position} 番目に置きました。`,
  reorderCancelled: (name) => `取り消しました。${name} を元の位置に戻しました。`,
  originalImage: (name) => `${name} の元の画像`,
  zoomIn: '拡大',
  zoomOut: '縮小',
  inputPlaceholder: 'PDF や画像をドロップするか、文章を貼り付けてください。',
  outputPlaceholder: '結果がここに表示されます。そのまま編集もできます。',
  moreFiles: 'ファイルは続けて追加できます。',
  dropOverlay: 'ドロップして追加',
  options: '設定',
  sectionCleanup: '出力',
  sectionDisplay: '表示',
  keepIndent: '字下げを残す',
  keepBlankLines: '空行を残す',
  stripHeaderFooter: 'ヘッダーとページ番号を取り除く',
  dehyphenate: '行末で分かれた英単語をつなぐ',
  cjkSpaces: '日本語の文字間の半角スペース',
  cjkSmart: '自動',
  cjkRemove: '取り除く',
  cjkKeep: '残す',
  cjkHint: {
    smart: '紙面の都合で入ったものだけ取り除きます。',
    remove: '文字間のスペースをすべて取り除きます。',
    keep: 'スペースをそのまま残します。',
  },
  licenses: 'ライセンス',
  licensesIntro: 'Pastable は MIT ライセンスのオープンソースソフトウェアです。以下のソフトウェアとフォントを使用しています。',
  thirdParty: '使用しているソフトウェアとフォント',
  fullTextBefore: 'すべてのパッケージの一覧とライセンスの全文は ',
  fullTextAfter: ' にあります。',
  close: '閉じる',
  stats: (s) =>
    [
      `${num(s.paragraphs)} 段落`,
      `${num(s.chars)} 文字`,
      s.joined ? `改行を ${num(s.joined)} か所つなぎました` : '',
      s.removed ? `ヘッダー・ページ番号を ${num(s.removed)} 行取り除きました` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  fileInfo: (f) => {
    if (f.kind === 'text') return 'テキスト';
    if (f.kind === 'image') return '画像 · 文字認識';
    const pages = `${num(f.pages.length)} ページ`;
    if (f.ocrPages === 0) return pages;
    if (f.ocrPages === f.pages.length) return `${pages} · 文字認識`;
    return `${pages} · うち ${num(f.ocrPages)} ページは文字認識`;
  },
  progress: (s) => {
    if (!s) return '待機中';
    if (s.kind === 'reading') return s.total ? `読み込み中…（${s.page} / ${s.total} ページ）` : '読み込み中…';
    if (s.preparing) {
      return s.download === undefined ? '文字認識の準備中…' : `文字認識用のデータをダウンロード中… ${percent(s.download)}`;
    }
    const label = s.page ? `${s.page} ページ目を文字認識中…（${s.index} / ${s.count}）` : '文字認識中…';
    return s.ratio === undefined ? label : `${label} ${percent(s.ratio)}`;
  },
  failure: (f) => {
    switch (f.kind) {
      case 'unsupported-type':
        return 'この形式には対応していません。PDF・画像・テキストファイルが使えます。';
      case 'password':
        return `${f.name} はパスワードで保護されているため開けません。`;
      case 'image':
        return `${f.name} を開けませんでした。PNG か JPEG に変換してお試しください。`;
      case 'format':
        return `${f.name} は対応していない形式です。PDF・画像・テキストファイルが使えます。`;
      case 'damaged':
        return `${f.name} を読み込めませんでした。ファイルが壊れている可能性があります。`;
    }
  },
};

export const messages: Record<Lang, Messages> = { en, ja };

/** 言語の選択肢。それぞれの言語での呼び名で示す。 */
export const languages: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
];

const STORAGE_KEY = 'pastable:lang';

/** 前に選んだ言語があればそれを、なければブラウザの言語設定に合わせる（日本語以外は英語）。 */
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ja') return saved;
  } catch {
    // 読めなければブラウザの設定に従う
  }
  const preferred = typeof navigator === 'undefined' ? '' : (navigator.languages?.[0] ?? navigator.language ?? '');
  return preferred.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

const I18nContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void; t: Messages }>({
  lang: 'en',
  setLang: () => {},
  t: en,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const t = messages[lang];

  // ページの言語・タイトル・説明も、選んだ言語に合わせる
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description);
  }, [lang, t]);

  const setLang = (next: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 保存できなくても、このページを開いているあいだは切り替わる
    }
    setLangState(next);
  };

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
