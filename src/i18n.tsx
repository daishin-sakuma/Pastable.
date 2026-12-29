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
    'Copy text out of PDFs and images without the stray line breaks and spaces that page layout leaves behind. Paragraphs, blank lines and indents are kept. Everything runs in your browser.',
  tagline: 'Copy text out of PDFs and images without the stray line breaks and spaces.',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  language: 'Language',
  original: 'Original',
  cleaned: 'Cleaned up',
  originalLabel: 'Original text',
  cleanedLabel: 'Cleaned-up text',
  sample: 'Try a sample',
  clear: 'Clear',
  choose: 'Choose files',
  copy: 'Copy',
  copied: 'Copied',
  remove: (name: string) => `Remove ${name}`,
  inputPlaceholder:
    'Drop a PDF or an image here, or choose files.\n\nYou can also paste text copied from a PDF, or paste a screenshot with ⌘V / Ctrl+V.',
  outputPlaceholder: 'The cleaned-up text appears here. You can edit it before copying.',
  moreFiles: 'Drop more files to add them after these.',
  dropOverlay: 'Drop files to add them',
  options: 'Options',
  keepIndent: 'Keep paragraph indents',
  keepBlankLines: 'Keep blank lines',
  stripHeaderFooter: 'Remove headers and page numbers',
  dehyphenate: 'Rejoin words hyphenated at line ends',
  cjkSpaces: 'Spaces between Japanese characters',
  cjkSmart: 'Auto (remove layout artifacts)',
  cjkRemove: 'Remove all',
  cjkKeep: 'Keep all',
  privacy:
    'Files and text are processed entirely in your browser and are never uploaded. Reading images and scanned PDFs downloads text-recognition data the first time (up to about 160 MB for Japanese).',
  note: 'Line breaks caused by the page layout are joined. Lines that end short of the margin, blank lines, indents and list items are kept. Vertical Japanese text is read from images and scanned PDFs only. Japanese text recognition uses NDLOCR-Lite by the National Diet Library, Japan.',
  licenses: 'Licenses',
  openSource: 'Open source under the MIT License.',
  licensesIntro:
    'Pastable is open-source software released under the MIT License. It is built with the open-source software and fonts listed below.',
  thirdParty: 'Third-party software and fonts',
  fullTextBefore: 'The complete list of bundled packages, with the full text of each license, is in ',
  fullTextAfter: '.',
  close: 'Close',
  stats: (s: { paragraphs: number; chars: number; joined: number; removed: number }) =>
    [
      plural(s.paragraphs, 'paragraph'),
      plural(s.chars, 'character'),
      `${plural(s.joined, 'line break')} joined`,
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
  status: (s: LoadStatus | null) => {
    if (!s) return 'Reading…';
    if (s.kind === 'reading') {
      return s.total ? `Reading ${s.name}… (page ${s.page} of ${s.total})` : `Reading ${s.name}…`;
    }
    const label = s.page
      ? `Recognizing text on page ${s.page} of ${s.name}… (${s.index} of ${s.count})`
      : `Recognizing text in ${s.name}…`;
    if (s.preparing) {
      return s.download === undefined
        ? `${label} Preparing text-recognition data`
        : `${label} Downloading text-recognition data ${percent(s.download)}`;
    }
    return s.ratio === undefined ? label : `${label} ${percent(s.ratio)}`;
  },
  failure: (f: LoadFailure) => {
    switch (f.kind) {
      case 'unsupported-type':
        return 'That file type is not supported. Use a PDF, an image (PNG, JPEG, …), or a text file.';
      case 'password':
        return `${f.name} is password-protected and can’t be opened.`;
      case 'image':
        return `${f.name} could not be opened as an image. Try converting it to PNG or JPEG.`;
      case 'format':
        return `${f.name} is not a supported format. Use a PDF, an image, or a text file.`;
      case 'damaged':
        return `${f.name} could not be read. Check that the file isn’t damaged.`;
    }
  },
};

export type Messages = typeof en;

const ja: Messages = {
  title: 'Pastable — PDF・画像の文章を貼り付けやすく',
  description:
    'PDF や画像の文章から、紙面の都合で入った改行や空白を取り除き、そのまま貼り付けられる形に整えます。段落・空行・字下げは残します。処理はすべてブラウザの中で行います。',
  tagline: 'PDF や画像の文章を、余計な改行や空白のない、そのまま貼り付けられる形に整えます。',
  theme: 'テーマ',
  light: 'ライト',
  dark: 'ダーク',
  system: 'システム',
  language: '言語',
  original: '元の文章',
  cleaned: '整えた文章',
  originalLabel: '元の文章',
  cleanedLabel: '整えた文章',
  sample: 'サンプルを入れる',
  clear: 'クリア',
  choose: 'ファイルを選ぶ',
  copy: 'コピー',
  copied: 'コピーしました',
  remove: (name) => `${name} を取り除く`,
  inputPlaceholder:
    'PDF や画像をここにドロップするか、ファイルを選んでください。\n\nPDF からコピーした文章や、スクリーンショットを貼り付けることもできます（⌘V / Ctrl+V）。',
  outputPlaceholder: '整えた文章がここに表示されます。コピーする前に手直しもできます。',
  moreFiles: 'ファイルをドロップすると、この後ろに追加されます。',
  dropOverlay: 'ドロップして追加',
  options: '設定',
  keepIndent: '段落頭の字下げを残す',
  keepBlankLines: '空行を残す',
  stripHeaderFooter: 'ヘッダー・ページ番号を取り除く',
  dehyphenate: '行末のハイフンで切れた英単語をつなぐ',
  cjkSpaces: '和文の文字間の半角スペース',
  cjkSmart: '自動（組版によるものだけ取り除く）',
  cjkRemove: 'すべて取り除く',
  cjkKeep: 'すべて残す',
  privacy:
    'ファイルと文章はブラウザの中だけで処理され、サーバーには送信されません。画像やスキャンした PDF を読み取るときは、初回だけ文字認識用のデータをダウンロードします（和文の場合は最大で約 160MB）。',
  note: '紙面の都合で入った改行はつなぎます。右端に届かずに終わる行・空行・字下げ・箇条書きは残します。縦書きは、画像とスキャンした PDF で読み取れます。和文の文字認識には、国立国会図書館の NDLOCR-Lite を使っています。',
  licenses: 'ライセンス',
  openSource: 'MIT ライセンスのオープンソースです。',
  licensesIntro:
    'Pastable は MIT ライセンスで公開しているオープンソースソフトウェアです。以下のオープンソースソフトウェアと書体を使用しています。',
  thirdParty: '使用しているソフトウェアと書体',
  fullTextBefore: '同梱しているすべてのパッケージの一覧と、それぞれのライセンス全文は ',
  fullTextAfter: ' にあります。',
  close: '閉じる',
  stats: (s) =>
    [
      `${num(s.paragraphs)} 段落`,
      `${num(s.chars)} 文字`,
      `改行を ${num(s.joined)} か所つなぎました`,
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
  status: (s) => {
    if (!s) return '読み込んでいます…';
    if (s.kind === 'reading') {
      return s.total
        ? `${s.name} を読み込んでいます…（${s.page} / ${s.total} ページ）`
        : `${s.name} を読み込んでいます…`;
    }
    const label = s.page
      ? `${s.name} の ${s.page} ページ目を文字認識しています…（${s.index} / ${s.count}）`
      : `${s.name} を文字認識しています…`;
    if (s.preparing) {
      return s.download === undefined ? `${label} 認識用データを準備中` : `${label} 認識用データをダウンロード中 ${percent(s.download)}`;
    }
    return s.ratio === undefined ? label : `${label} ${percent(s.ratio)}`;
  },
  failure: (f) => {
    switch (f.kind) {
      case 'unsupported-type':
        return '対応していない形式です。PDF・画像（PNG、JPEG など）・テキストファイルに対応しています。';
      case 'password':
        return `${f.name} はパスワードで保護されているため、開けません。`;
      case 'image':
        return `${f.name} を画像として開けませんでした。PNG か JPEG に変換してお試しください。`;
      case 'format':
        return `${f.name} は対応していない形式です。PDF・画像・テキストファイルに対応しています。`;
      case 'damaged':
        return `${f.name} を読み込めませんでした。ファイルが壊れていないかご確認ください。`;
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
