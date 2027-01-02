/** 画面の文言（英語・日本語）と、表示する言語の切り替え。 */
import { createContext, useContext, useEffect, useState } from 'react';
import type { LoadedFile, LoadStatus } from './process';
import { isPage, pathLang, pathOf, pathTopic, urlOf } from './urls';
import type { Topic } from './urls';

export type Lang = 'en' | 'ja';

/** ファイルを読み込めなかった理由。表示するときに、その時点の言語の文面にする。 */
export type FileError = 'password' | 'image' | 'format' | 'unavailable' | 'damaged';

const num = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

const en = {
  // 検索結果と共有カードに出る題と説明
  title: 'Pastable. — Remove line breaks from copied PDF text',
  description:
    'Remove stray line breaks and spaces from text copied from a PDF or terminal, keeping paragraphs and indents. Reads images too. Free, in your browser.',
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
  preview: 'Markdown preview',
  // 文ごとに分けてある（幅が足りないときに、文の切れ目で折り返すため）
  previewHelp: ['Shows tables and lists the way they’ll look.', 'The text you copy stays the same.'],
  previewLabel: 'Preview of the cleaned-up text',
  previewPlaceholder: 'The preview appears here.',
  previewReadOnly: ['You can’t edit in the preview.', 'Turn off the preview to edit.'],
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Couldn’t copy. Press ⌘C (Ctrl+C).',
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
  sectionPrivacy: 'Privacy',
  analytics: 'Send usage statistics',
  analyticsHint: 'Counts visits and actions with Google Analytics. Files and text are never sent.',
  // 同意を得てから計測する地域で、はじめに画面の下に出す案内
  consent: {
    label: 'Usage statistics',
    body: 'May Pastable. count visits and actions with Google Analytics? Your files and text are never sent.',
    allow: 'Allow',
    decline: 'Decline',
  },
  joinLines: 'Join wrapped lines',
  keepIndent: 'Keep indents',
  keepBlankLines: 'Keep blank lines',
  stripHeaderFooter: 'Remove headers and page numbers',
  dehyphenate: 'Rejoin words split across lines',
  wideSymbols: 'Full-width symbols in scanned Japanese',
  markdownTables: 'Turn ruled tables into Markdown',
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
  // 途中の「GitHub」が、ソースコードへのリンクになる
  licensesIntroBefore: 'Pastable. is open source under the MIT License. The source code is on ',
  licensesIntroAfter: '. It uses the software and fonts listed below.',
  brandBefore: 'The Pastable. name, logo and icon are not covered by the MIT License. See the ',
  brandLink: 'name and logo policy',
  brandAfter: '.',
  thirdParty: 'Third-party software and fonts',
  fullTextBefore: 'Every bundled package and the full license texts are listed in ',
  fullTextAfter: '.',
  close: 'Close',
  // 道具の下に置く説明。何をするものかを、検索から来た人と検索エンジンに伝える
  about: {
    heading: 'Remove the line breaks a PDF adds to copied text',
    lead: [
      'When you copy text out of a PDF, every line of the page comes along as a line break. Sentences arrive chopped into pieces, with stray spaces and page numbers mixed in.',
      'Pastable. tells the breaks that came from the page layout apart from the ones the writer intended. It joins the first kind and keeps the second, so the text pastes as clean paragraphs.',
    ],
    demo: {
      label: 'Example: text copied from a PDF, before and after cleaning up',
      slider: 'Divider between the original and the cleaned-up text',
      // 入力を等幅の書体で出すか（端末からコピーした文章の例は、桁をそろえて見せる）
      mono: false,
      before: [
        'Text in a PDF is wrapped to fit the',
        'page. Copy it, and every line ends',
        'in a break, with long words hyphen-',
        '— 12 —',
        'ated across lines.',
        '',
        'Paragraph breaks stay where the',
        'writer put them.',
      ],
      after:
        'Text in a PDF is wrapped to fit the page. Copy it, and every line ends in a break, with long words hyphenated across lines.\n\nParagraph breaks stay where the writer put them.',
    },
    casesTitle: 'When it helps',
    cases: [
      [
        'Before pasting into a translator or an AI assistant',
        'Sentences broken mid-line confuse translators and chat assistants such as DeepL, Google Translate and ChatGPT. Joining the lines first lets them read each sentence whole.',
      ],
      [
        'Quoting from papers and reports',
        'Copy passages from a paper or a report into your notes or an email with the paragraphs intact. Two-column pages are put back into reading order, and page numbers and running headers are left out.',
      ],
      [
        'Turning scans and photos into text',
        'Scanned documents, screenshots and photos of a page become text you can edit.',
      ],
      [
        'Pasting what an AI CLI wrote',
        'Text copied from Claude Code, Codex CLI, Gemini CLI or any other terminal comes with a line break at every wrap and spaces in front of each line. Those are removed too.',
      ],
    ] as [title: string, body: string][],
    // ほかのページから、このページへ案内するときの言葉：どんなときのページか、リンクの文字
    nav: ['Copying from a PDF?', 'Clean up text copied from a PDF'] as [hint: string, link: string],
    featuresTitle: 'What it does',
    features: [
      [
        'Joins wrapped lines',
        'Line breaks left by the width of the page are joined. Paragraph breaks, blank lines and indents stay where the writer put them. It also works on text copied from a terminal, such as the output of an AI coding tool.',
      ],
      [
        'Removes headers and page numbers',
        'Lines repeated on every page are left out, and sentences that run across a page break are joined.',
      ],
      [
        'Mends split words and spacing',
        'Words split by a hyphen at the end of a line are put back together, and stray spaces inside Japanese text are removed.',
      ],
      [
        'Reads images and scanned PDFs',
        'Text in photos, screenshots and scanned pages is recognized with OCR, including vertical Japanese.',
      ],
      ['Combines several files', 'Add as many PDFs and images as you like and drag them into order. The text follows.'],
      ['Stays on your device', 'Files and text are processed inside your browser and are never sent to a server.'],
    ] as [title: string, body: string][],
    stepsTitle: 'How to use it',
    steps: [
      'Drop a PDF or an image, or paste the text you copied. Screenshots can be pasted straight in with ⌘V (Ctrl+V).',
      'The cleaned-up text appears on the right. You can edit it there.',
      'Press Copy and paste it wherever you need it.',
    ],
    rulesTitle: 'How it decides which breaks to join',
    rulesIntro:
      'A PDF records where every character sits, so Pastable. can see where each line ends and how far away the next one starts. It decides from that.',
    rules: [
      [
        'A line runs to the right edge of the page and wraps',
        'Joined. English gets a single space; Japanese gets none.',
      ],
      ['A line stops short of the right edge', 'Kept, as a break the writer intended.'],
      ['The gap between two lines is wider than the rest', 'Kept as a blank line.'],
      ['The next line starts with an indent', 'Starts a new paragraph.'],
      [
        'A line starts with a bullet or a number',
        'Each item stays separate. Only the wrapping inside an item is joined.',
      ],
      [
        'A sentence continues across a page or a column',
        'Joined, with the page number and header in between left out.',
      ],
    ] as [layout: string, handling: string][],
    faqTitle: 'Questions',
    faq: [
      [
        'Are my files uploaded anywhere?',
        'No. Reading files and recognizing text both happen inside your browser. Your files and text are never sent to a server.',
      ],
      ['Is it free?', 'Yes. Pastable. is free, needs no account, and is open source under the MIT License.'],
      [
        'Why does text copied from a PDF have a line break on every line?',
        'A PDF records where each character sits on the page, not where a paragraph ends. So every line of the page is copied with a line break at its end. Pastable. works out from the length of the lines and the space between them which breaks are only wraps, and removes those.',
      ],
      [
        'Which files can it read?',
        'PDFs, images (PNG, JPEG, GIF, WebP and BMP) and text files. Scanned PDFs with no text layer are read with OCR. Password-protected PDFs can’t be opened.',
      ],
      [
        'Does it work on text copied from a terminal or an AI CLI?',
        'Yes. Paste text copied from Claude Code, Codex CLI, Gemini CLI or another tool that runs in a terminal, and the line breaks and indents added by the width of the window are removed. Tables drawn with box characters are turned back into Markdown tables, and code is left as it is.',
      ],
      [
        'Does it read Japanese and vertical text?',
        'Yes. Japanese is recognized with NDLOCR-Lite, the model published by the National Diet Library of Japan, in both horizontal and vertical layouts.',
      ],
      [
        'Why does the first image take a while?',
        'The first time, your browser downloads the text-recognition data (up to about 160 MB for Japanese). It is stored in the browser, so later images start right away.',
      ],
      [
        'What if lines are joined or kept in the wrong place?',
        'Open Settings at the top right. You can turn off joining lines, keep or drop indents and blank lines, and choose how spaces in Japanese text are handled. Changes apply at once.',
      ],
    ] as [question: string, answer: string][],
    // 計測しているときだけ、「よくある質問」の最後に足す（src/analytics.ts の faqOf）
    analytics: [
      'Does Pastable. collect any data?',
      'It counts visits and a few actions, such as adding a file or copying the result, with Google Analytics, which uses cookies. File names, file contents and your text are never included. In Europe (judged by the time zone of your device) this stays off until you allow it, and you can turn it off at any time in Settings.',
    ] as [question: string, answer: string],
    back: 'Back to the app',
    source: 'Source on GitHub',
  },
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
  /** ファイルの行に出す進みぐあい。まだ始まっていなければ順番待ち。どこまで進んだかは、隣のバーと数字で示す。 */
  progress: (s: LoadStatus | null) => {
    if (!s) return 'Waiting';
    if (s.kind === 'reading') return s.total ? `Reading… (page ${s.page} of ${s.total})` : 'Reading…';
    if (s.preparing) {
      return s.download === undefined ? 'Preparing text recognition…' : 'Downloading text-recognition data…';
    }
    return s.page ? `Recognizing text on page ${s.page}… (${s.index} of ${s.count})` : 'Recognizing text…';
  },
  /** 読み込みが済んだファイルの数（読み上げ用。画面には「3 / 8」の形で出す）。 */
  overall: (done: number, total: number) => `${num(done)} of ${plural(total, 'file')} done`,
  // ファイルの行の中に出すので、ファイル名は入れない
  fileError: (kind: FileError): string => {
    switch (kind) {
      case 'password':
        return 'Password-protected, so it can’t be opened.';
      case 'image':
        return 'Couldn’t open this image. Try converting it to PNG or JPEG.';
      case 'format':
        return 'This format isn’t supported. Use a PDF, an image or a text file.';
      case 'unavailable':
        return 'Couldn’t load the data needed. Check your connection and try again.';
      case 'damaged':
        return 'Couldn’t read this file. It may be damaged.';
    }
  },
};

export type Messages = typeof en;

const ja: Messages = {
  title: 'Pastable. — PDFコピペの余計な改行を削除する整形ツール',
  description:
    'PDFやAIのCLIからコピーした文章の余計な改行や空白を取り除く、無料の整形ツール。画像やスキャンしたPDFの文字認識、縦書きにも対応。登録不要で、ファイルは送信されません。',
  tagline: 'PDFや画像の文章から、余計な改行や空白を取り除きます。',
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
  preview: 'Markdownプレビュー',
  previewHelp: ['表や箇条書きを、組んだ見た目で確かめます。', 'コピーされる文章は変わりません。'],
  previewLabel: '出力のプレビュー',
  previewPlaceholder: 'プレビューがここに表示されます。',
  previewReadOnly: ['プレビュー中は編集できません。', '編集するには、プレビューを切ってください。'],
  copy: 'コピー',
  copied: 'コピーしました',
  copyFailed: 'コピーできませんでした。⌘C（Ctrl+C）を押してください。',
  remove: (name) => `${name}を削除`,
  reorder: (name) => `${name}を並べ替え`,
  reorderHelp:
    'スペースかEnterでファイルをつかみ、矢印キーで動かし、もう一度スペースかEnterで置きます。Escで取り消します。',
  reorderPicked: (name, position, total) => `${name}をつかみました。${total}個中${position}番目です。`,
  reorderMoved: (name, position, total) => `${name}は${total}個中${position}番目です。`,
  reorderDropped: (name, position, total) => `${name}を${total}個中${position}番目に置きました。`,
  reorderCancelled: (name) => `取り消しました。${name}を元の位置に戻しました。`,
  originalImage: (name) => `${name}の元の画像`,
  zoomIn: '拡大',
  zoomOut: '縮小',
  inputPlaceholder: 'PDFや画像をドロップするか、文章を貼り付けてください。',
  outputPlaceholder: '結果がここに表示されます。そのまま編集もできます。',
  moreFiles: 'ファイルは続けて追加できます。',
  dropOverlay: 'ドロップして追加',
  options: '設定',
  sectionCleanup: '出力',
  sectionDisplay: '表示',
  sectionPrivacy: 'プライバシー',
  analytics: '利用状況を送信する',
  analyticsHint: 'Google Analyticsで、訪問数と操作の回数を数えます。ファイルや文章は送信されません。',
  consent: {
    label: '利用状況の送信',
    body: 'Google Analyticsで、訪問数と操作の回数を数えてもよいですか？ファイルや文章が送信されることはありません。',
    allow: '許可する',
    decline: '許可しない',
  },
  joinLines: '折り返しの改行をつなぐ',
  keepIndent: '字下げを残す',
  keepBlankLines: '空行を残す',
  stripHeaderFooter: 'ヘッダーとページ番号を取り除く',
  dehyphenate: '行末で分かれた英単語をつなぐ',
  wideSymbols: '画像から読んだ記号を全角にする',
  markdownTables: '罫線の表をMarkdownの表にする',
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
  licensesIntroBefore: 'Pastable.はMITライセンスのオープンソースソフトウェアです。ソースコードは',
  licensesIntroAfter: 'で公開しています。以下のソフトウェアとフォントを使用しています。',
  brandBefore: 'Pastable.の名称、ロゴ、アイコンはMITライセンスの対象外です。詳しくは',
  brandLink: '名称とロゴの取り扱い',
  brandAfter: 'をご覧ください。',
  thirdParty: '使用しているソフトウェアとフォント',
  fullTextBefore: 'すべてのパッケージの一覧とライセンスの全文は',
  fullTextAfter: 'にあります。',
  close: '閉じる',
  about: {
    heading: 'PDFのコピペで入る余計な改行を、きれいに取り除く',
    lead: [
      'PDFの文章をコピーするとき、紙面の都合で挿入された行の折り返しが「改行」として解釈されてしまうことがあります。そのため、ただ行が変わっただけなのに改行や空白が入り込み、ひと続きの文章がこま切れになってしまいます。',
      'Pastable.は、こうした紙面の都合による改行を見分けて、文章をもとのなめらかな形に戻します。ページ番号やヘッダーのように、PDF上でしか意味を持たないものも取り除くことができます。',
    ],
    demo: {
      label: '整形の例：PDFからコピーした文章と、整えたあとの文章',
      slider: '入力と出力の境目',
      mono: false,
      before: [
        'PDFの文章は、紙面の幅に合わ',
        'せて折り返されています。その',
        'ままコピーすると、行の終わり',
        '— 12 —',
        'ごとに改行が入ります。',
        '　段落の切れ目と字下げは、そ',
        'のまま残ります。',
      ],
      after:
        'PDFの文章は、紙面の幅に合わせて折り返されています。そのままコピーすると、行の終わりごとに改行が入ります。\n　段落の切れ目と字下げは、そのまま残ります。',
    },
    casesTitle: 'こんなときに',
    cases: [
      [
        '翻訳ツールや生成AIに貼り付けるとき',
        '行の途中で文が切れていると、訳文や回答も不自然になります。DeepLやGoogle翻訳、ChatGPTなどに貼り付ける前に改行をつないでおくと、文のまとまりが正しく伝わります。',
      ],
      [
        '論文や資料から書き写すとき',
        '論文や報告書からコピーした文章を、段落の形を保ったままメモやメールに貼り付けられます。二段組の紙面は読む順に並べ直し、ページ番号やヘッダーは取り除きます。',
      ],
      [
        'スキャンした書類や写真を文字にするとき',
        '紙の書類のスキャン、スクリーンショット、写真に写った文章を、編集できる文字に変えられます。',
      ],
      [
        'AIのCLIの出力を貼り付けるとき',
        'Claude Code、Codex CLI、Gemini CLIなどのターミナルからコピーした文章には、画面の幅で折り返された改行と行頭の空白が付いてきます。これも取り除きます。',
      ],
    ],
    nav: ['PDFからコピーした文章を貼り付けるとき', 'PDFからコピーした文章を整える'],
    featuresTitle: 'できること',
    features: [
      [
        '折り返しの改行をつなぐ',
        '紙面の幅で折り返しただけの改行をつなぎます。段落の切れ目、空行、字下げはそのまま残ります。ターミナルからコピーした文章（AIツールの出力など）にも使えます。',
      ],
      ['ヘッダーとページ番号を取り除く', '各ページに繰り返し出る行を取り除き、ページをまたいで続く文をつなぎます。'],
      [
        '余計な空白を取り除く',
        '和文の文字のあいだに入り込んだ半角スペースを取り除き、行末のハイフンで分かれた英単語をつなぎます。',
      ],
      [
        '画像の文字を読み取る',
        '写真やスクリーンショット、スキャンしたPDFの文字を、文字認識（OCR）で読み取ります。縦書きにも対応しています。',
      ],
      [
        '複数のファイルをまとめる',
        'PDFや画像をいくつでも追加して、ドラッグで並べ替えられます。文章もその順に並びます。',
      ],
      ['ブラウザの中で処理する', 'ファイルも文章も、ブラウザの中だけで処理します。サーバーには送信されません。'],
    ],
    stepsTitle: '使い方',
    steps: [
      'PDFや画像をドロップするか、コピーした文章を貼り付けます。スクリーンショットは⌘V（Ctrl+V）でそのまま貼り付けられます。',
      '右の「出力」に、整えた文章が表示されます。その場で手直しもできます。',
      '「コピー」を押して、貼り付けたい場所へ持っていきます。',
    ],
    rulesTitle: '改行をつなぐか残すかの決め方',
    rulesIntro:
      'PDFは文字の位置を持っているので、行がどこで終わり、次の行とどれだけ離れているかが分かります。Pastable.は、これを手がかりに判断します。',
    rules: [
      ['行が紙面の右端まで届いて折り返している', 'つなぎます。和文はそのまま、英文はスペースを1つ入れます。'],
      ['行が右端に届かずに終わっている', '書き手が入れた改行とみて、残します。'],
      ['行間がほかより広く空いている', '空行として残します。'],
      ['次の行が字下げで始まっている', '新しい段落にします。'],
      ['箇条書きの記号や番号で始まっている', '項目ごとに分け、項目の中の折り返しだけをつなぎます。'],
      ['ページや段の切り替わりで文が続いている', 'つなぎます。あいだのページ番号やヘッダーは取り除きます。'],
    ],
    faqTitle: 'よくある質問',
    faq: [
      [
        'ファイルや文章は、どこかに送信されますか？',
        'いいえ。ファイルの読み込みも文字認識も、すべてブラウザの中で行います。ファイルや文章がサーバーに送信されることはありません。',
      ],
      [
        '無料で使えますか？',
        'はい。Pastable.は無料の整形ツールで、登録も要りません。MITライセンスのオープンソースソフトウェアです。',
      ],
      [
        'PDFの文章をコピーすると、なぜ行ごとに改行が入るのですか？',
        'PDFは、文字を紙面のどこに置くかを記録した形式で、段落がどこで終わるかは記録していません。そのため、紙面の行の終わりが、すべて改行としてコピーされます。Pastable.は、行の長さや行間から、折り返しただけの改行を見分けて削除します。',
      ],
      [
        'どんなファイルを読み込めますか？',
        'PDF、画像（PNG・JPEG・GIF・WebP・BMP）、テキストファイルです。文字の情報をもたないスキャンしたPDFは、文字認識で読み取ります。パスワードで保護されたPDFは開けません。',
      ],
      [
        'ターミナルやAIのCLIからコピーした文章にも使えますか？',
        'はい。Claude Code、Codex CLI、Gemini CLIなど、ターミナルで動くツールの出力をコピーして貼り付けると、画面の幅で折り返された改行と行頭の空白を取り除きます。罫線で描かれた表はMarkdownの表に戻し、コードはそのまま残します。',
      ],
      [
        '縦書きの文章も読めますか？',
        'はい。和文の文字認識には、国立国会図書館が公開しているNDLOCR-Liteを使っており、横書きと縦書きの両方を読み取れます。',
      ],
      [
        'はじめて画像を読み込むとき、時間がかかるのはなぜですか？',
        '初回だけ、文字認識用のデータ（和文の場合は最大で約160MB）をダウンロードするためです。データはブラウザに保存されるので、2回目からはすぐに始まります。',
      ],
      [
        '改行のつなぎ方が思ったとおりにならないときは？',
        '右上の設定で、整え方を変えられます。折り返しの改行をつなぐかどうか、字下げや空行を残すかどうか、和文の文字間のスペースをどう扱うかを選べます。変更はすぐ結果に反映されます。',
      ],
    ],
    analytics: [
      '利用状況は記録されますか？',
      '訪問数と、ファイルの追加やコピーといった操作の回数を、Google Analyticsで数えています（Cookieを使います）。ファイル名、ファイルの中身、文章が含まれることはありません。ヨーロッパ（端末のタイムゾーンで見分けます）では、許可をいただくまで記録しません。設定でいつでも止められます。',
    ],
    back: 'アプリに戻る',
    source: 'ソースコード（GitHub）',
  },
  stats: (s) =>
    [
      `${num(s.paragraphs)}段落`,
      `${num(s.chars)}文字`,
      s.joined ? `改行を${num(s.joined)}か所つなぎました` : '',
      s.removed ? `ヘッダー・ページ番号を${num(s.removed)}行取り除きました` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  fileInfo: (f) => {
    if (f.kind === 'text') return 'テキスト';
    if (f.kind === 'image') return '画像 · 文字認識';
    const pages = `${num(f.pages.length)}ページ`;
    if (f.ocrPages === 0) return pages;
    if (f.ocrPages === f.pages.length) return `${pages} · 文字認識`;
    return `${pages} · うち${num(f.ocrPages)}ページは文字認識`;
  },
  progress: (s) => {
    if (!s) return '待機中';
    if (s.kind === 'reading') return s.total ? `読み込み中…（${s.page} / ${s.total}ページ）` : '読み込み中…';
    if (s.preparing) return s.download === undefined ? '文字認識の準備中…' : '文字認識用のデータをダウンロード中…';
    return s.page ? `${s.page}ページ目を文字認識中…（${s.index} / ${s.count}）` : '文字認識中…';
  },
  overall: (done, total) => `${num(total)}件中${num(done)}件完了`,
  fileError: (kind) => {
    switch (kind) {
      case 'password':
        return 'パスワードで保護されているため開けません。';
      case 'image':
        return '開けませんでした。PNGかJPEGに変換してお試しください。';
      case 'format':
        return '対応していない形式です。PDF・画像・テキストファイルが使えます。';
      case 'unavailable':
        return '必要なデータを取得できませんでした。接続を確かめて、もう一度お試しください。';
      case 'damaged':
        return '読み込めませんでした。ファイルが壊れている可能性があります。';
    }
  },
};

export const messages: Record<Lang, Messages> = { en, ja };

/** 主題ごとに差し替える文言。ここにないものは、PDF のページと同じものを使う。 */
type TopicMessages = Pick<Messages, 'title' | 'description' | 'tagline' | 'inputPlaceholder'> & {
  about: Pick<
    Messages['about'],
    'heading' | 'lead' | 'demo' | 'cases' | 'nav' | 'steps' | 'rulesIntro' | 'rules' | 'faq'
  >;
};

/** 最初のページの「よくある質問」から、同じ質問と答えを使う（質問の書き出しで選ぶ）。 */
const shared = (t: Messages, start: string) => {
  const entry = t.about.faq.find(([question]) => question.startsWith(start));
  if (!entry) throw new Error(`よくある質問に「${start}」で始まるものがありません`);
  return entry;
};
const FREE_EN = shared(en, 'Is it free');
const FREE_JA = shared(ja, '無料で');

/**
 * 端末（AI の CLI など）からコピーした文章のページ（/terminal/ と /ja/terminal/）の文言。
 * 例の「入力」は、Ink（端末の画面を描くライブラリ）と同じ折り返し方で、40 桁に折り返したもの。
 */
const terminal: Record<Lang, TopicMessages> = {
  en: {
    title: 'Pastable. — Fix line breaks in text copied from Claude Code',
    description:
      'Fix text copied from Claude Code, Codex CLI, Gemini CLI or any terminal. Joins wrapped lines, keeps lists, tables and code. Free, in your browser.',
    tagline: 'Copy text from a terminal or an AI CLI without stray line breaks or indents.',
    inputPlaceholder: 'Paste text copied from a terminal, or drop a PDF or image.',
    about: {
      heading: 'Remove the line breaks a terminal adds to copied text',
      lead: [
        'AI tools that run in a terminal, such as Claude Code, Codex CLI and Gemini CLI, wrap their answers to the width of the window. Copy that text, and every line ends in a break and starts with the spaces that indented it.',
        'Pastable. joins the breaks that only come from the width of the window, and removes the indent and the marker in front of the answer (such as ⏺). Paragraphs, lists and code stay as they are, and tables drawn with box characters are turned back into Markdown tables, so there is less to fix by hand after pasting.',
      ],
      demo: {
        label: 'Example: text copied from a terminal, before and after cleaning up',
        slider: en.about.demo.slider,
        mono: true,
        before: [
          '⏺ The test failed because the cache key',
          '  left out the locale. I added it and',
          '  wrote a test for both languages.',
          '',
          '  - Old cache entries are never read',
          '    again. They simply expire.',
          '  - Run npm test to check.',
        ],
        after:
          'The test failed because the cache key left out the locale. I added it and wrote a test for both languages.\n\n- Old cache entries are never read again. They simply expire.\n- Run npm test to check.',
      },
      cases: [
        [
          'Pasting an answer into a document or a chat',
          'Put an explanation or a summary written by an AI CLI into a pull request, a chat or an email without deleting the line breaks one by one.',
        ],
        [
          'Handing text to another AI or a translator',
          'Sentences broken mid-line confuse translation tools and chat assistants. Joining the lines first lets them read each sentence whole.',
        ],
        [
          'Long URLs and file paths cut in two',
          'A URL or a path cut at the right edge of the window is joined back together without a space.',
        ],
        [
          'Answers with tables and code',
          'Tables drawn with box characters are turned back into Markdown tables, and the lines wrapped inside each cell are joined. Code inside ``` fences is kept as it is, indents included.',
        ],
      ],
      nav: [
        'Copying from Claude Code, Codex CLI, Gemini CLI or another terminal tool?',
        'Fix text copied from a terminal',
      ],
      steps: [
        'Select the text in your terminal, copy it, and paste it into the box on the left.',
        en.about.steps[1],
        en.about.steps[2],
      ],
      rulesIntro:
        'A terminal gives every character a fixed width, so the length of a line can be counted exactly. Pastable. takes the end of the longest line as the right edge of the window and decides from there.',
      rules: [
        [
          'The first word of the next line would not have fit on this one',
          'Joined. English gets a single space; Japanese gets none.',
        ],
        [
          'The first word of the next line would have fit, but the line ends anyway',
          'Kept, as a break the writer intended.',
        ],
        ['A long URL or path is cut at the right edge', 'Joined without a space.'],
        [
          'A list item continues on a line indented by the width of its marker',
          'Joined to the item. Nested items stay separate and keep their indent.',
        ],
        [
          'A table drawn with box characters (┌─┬─┐)',
          'Rewritten as a Markdown table. Lines wrapped inside a cell are joined.',
        ],
        ['A table written with pipes (|), or code inside ``` fences', 'Left exactly as it is.'],
        [
          'Spaces at the start of every line, and the marker in front of an answer (such as ⏺)',
          'The indent shared by all lines and the marker are removed. Deeper indents, as in code or a quote, are kept.',
        ],
      ],
      faq: [
        [
          'Which tools does it work with?',
          'Text copied from AI tools that run in a terminal, such as Claude Code, Codex CLI and Gemini CLI, and other text laid out the same way. Pastable. treats a paste as terminal text when every line after the first starts with two or more spaces.',
        ],
        [
          'Why does text copied from Claude Code break in the middle of sentences?',
          'Claude Code, like most tools that draw their own screen in a terminal, wraps each answer to the width of the window by writing real line breaks (a hard wrap). The terminal cannot tell those from the breaks the writer intended, so a copy picks up all of them, along with the spaces that indent each line.',
        ],
        [
          'Can I copy from Claude Code without the line breaks in the first place?',
          'For a whole answer, try the /copy command in Claude Code, which copies the last response to the clipboard. Pastable. is for everything else: part of an answer, text selected with the mouse, something you have already copied, or the output of another tool.',
        ],
        [
          'What happens to tables and code?',
          'A table drawn with box characters (such as ┌─┐) is rewritten as a Markdown table, and the lines wrapped inside each cell are joined. It becomes a table again wherever Markdown is read, and stays readable as plain text. To keep the table as it was drawn, turn this off in the settings. Tables written with pipes (|) and code inside ``` fences are kept exactly as they are. Code without fences is also kept line by line where most lines end in a semicolon or a brace. Long lines of other code that reach the right edge can be mistaken for prose and joined.',
        ],
        [
          'Is the text I paste sent anywhere?',
          'No. Everything happens inside your browser. The text you paste is never sent to a server.',
        ],
        FREE_EN,
        [
          'What if the result isn’t what I expected?',
          'You can edit the cleaned-up text in place. To stop lines from being joined at all, turn off joining lines in Settings at the top right.',
        ],
      ],
    },
  },
  ja: {
    title: 'Pastable. — Claude CodeなどAIのCLIのコピペの改行を削除',
    description:
      'Claude Code、Codex CLI、Gemini CLIなどのターミナルからコピーした文章の、折り返しの改行と行頭の空白を取り除く無料の整形ツール。表とコードもくずれません。文章は送信されません。',
    tagline: 'ターミナルやAIのCLIからコピーした文章から、余計な改行や空白を取り除きます。',
    inputPlaceholder: 'ターミナルからコピーした文章を貼り付けるか、PDFや画像をドロップしてください。',
    about: {
      heading: 'ターミナルからのコピペで入る余計な改行を、きれいに取り除く',
      lead: [
        'Claude Code、Codex CLI、Gemini CLIのようにターミナルで動くAIのツールは、回答を画面の幅に合わせて折り返して表示します。それをコピーすると、行の終わりごとに改行が入り、行の頭には字下げの空白が付いてきます。',
        'Pastable.は、画面の幅で折り返しただけの改行をつなぎ、行頭の空白と、回答の頭に付く印（⏺など）を取り除きます。段落、箇条書き、コードはそのまま残り、罫線で描かれた表はMarkdownの表に戻るので、貼り付けたあとの手直しが少なくて済みます。',
      ],
      demo: {
        label: '整形の例：ターミナルからコピーした文章と、整えたあとの文章',
        slider: ja.about.demo.slider,
        mono: true,
        before: [
          '⏺ テストが落ちていた原因は、キャッシュの',
          '  キーにロケールが入っていなかったことで',
          '  す。キーの先頭にロケールを足しました。',
          '',
          '  - 古いキャッシュは読まれなくなり、期限',
          '    が来ると消えます。',
          '  - npm testで確かめられます。',
        ],
        after:
          'テストが落ちていた原因は、キャッシュのキーにロケールが入っていなかったことです。キーの先頭にロケールを足しました。\n\n- 古いキャッシュは読まれなくなり、期限が来ると消えます。\n- npm testで確かめられます。',
      },
      cases: [
        [
          'AIの回答を、文書やチャットに貼るとき',
          'AIのCLIが書いた説明や要約を、プルリクエストの説明、チャット、メールなどに貼り付けるとき、途中の改行を1つずつ消す手間がなくなります。',
        ],
        [
          '別のAIや翻訳ツールに渡すとき',
          '行の途中で文が切れていると、訳文や回答も不自然になります。先に改行をつないでおくと、文のまとまりが正しく伝わります。',
        ],
        [
          '長いURLやファイルのパスが途中で切れたとき',
          '画面の右端で切られた長いURLやパスを、スペースを入れずにつなぎ直します。',
        ],
        [
          '表やコードが混ざっているとき',
          '罫線で描かれた表は、セルの中の折り返しをつないで、Markdownの表に戻します。```で囲まれたコードは、行をつながずにそのまま残します。字下げもくずれません。',
        ],
      ],
      nav: ['Claude Code、Codex CLI、Gemini CLIなどの出力を貼り付けるとき', 'ターミナルからコピーした文章を整える'],
      steps: ['ターミナルで文章を選んでコピーし、左の「入力」に貼り付けます。', ja.about.steps[1], ja.about.steps[2]],
      rulesIntro:
        'ターミナルでは文字の幅が決まっている（全角は2桁、半角は1桁）ので、行の長さを桁数で正確に測れます。Pastable.は、いちばん長い行の終わりを画面の右端とみて、次のように判断します。',
      rules: [
        [
          '次の行の最初の語が、この行の残りに入らずに折り返している',
          'つなぎます。和文はそのまま、英文はスペースを1つ入れます。',
        ],
        ['次の行の最初の語が入ったはずなのに、行が変わっている', '書き手が入れた改行とみて、残します。'],
        ['長いURLやパスが、右端で切れている', 'スペースを入れずにつなぎます。'],
        [
          '箇条書きの続きの行が、記号の幅だけ字下げされている',
          'その項目につなぎます。入れ子の項目は、字下げを残して分けます。',
        ],
        ['罫線（┌─┬─┐）で描かれた表', 'Markdownの表に書き直します。セルの中で折り返された行は、つなぎます。'],
        ['縦線（|）で書かれた表、```で囲まれたコード', '行をつながずに、そのまま残します。'],
        [
          'すべての行の頭にある空白と、回答の頭に付く印（⏺など）',
          '全体に共通する字下げと印を取り除きます。コードや引用のような、ほかより深い字下げは残します。',
        ],
      ],
      faq: [
        [
          'どのツールからコピーした文章に使えますか？',
          'Claude Code、Codex CLI、Gemini CLIのようにターミナルで動くAIのツールの出力と、同じ形で表示された文章に使えます。2行目からあとのすべての行が2文字以上の空白で始まっているとき、ターミナルからコピーした文章として扱います。',
        ],
        [
          'Claude Codeの出力をコピーすると、なぜ文の途中に改行が入るのですか？',
          'Claude Codeのように、ターミナルの中に自分で画面を描くツールは、回答を画面の幅に合わせて、実際の改行を入れて折り返します。ターミナルからは、その改行と、書き手が入れた改行の区別がつきません。そのため、コピーするとすべての改行が付いてきて、行の頭には字下げの空白も入ります。',
        ],
        [
          'はじめから改行を入れずにコピーする方法はありますか？',
          '回答をまるごとコピーするなら、Claude Codeの/copyコマンドで、最後の回答をクリップボードにコピーできます。回答の一部だけを使いたいとき、マウスで選んでコピーしたとき、すでにコピーしてしまった文章、ほかのツールの出力には、Pastable.が使えます。',
        ],
        [
          '表やコードはくずれませんか？',
          '罫線（┌─┐など）で描かれた表は、セルの中の折り返しをつないで、Markdownの表に書き直します。Markdownを読める場所ではそのまま表になり、ふつうの文章として貼っても読める形です。描かれた形のまま残したいときは、設定で切り替えられます。縦線（|）で書かれた表と、```で囲まれたコードは、手を加えずにそのまま残します。囲まれていないコードも、セミコロンや波かっこで終わる行が多いところは、行をつなぎません。それ以外のコードで、右端まで届く長い行が続くところは、文章と見分けられずにつながることがあります。',
        ],
        [
          '貼り付けた文章は、どこかに送信されますか？',
          'いいえ。整形はすべてブラウザの中で行います。貼り付けた文章がサーバーに送信されることはありません。',
        ],
        FREE_JA,
        [
          '思ったとおりに直らないときは？',
          '右の「出力」は、その場で手直しできます。行をまったくつなぎたくないときは、右上の設定で、折り返しの改行をつなぐのをやめられます。',
        ],
      ],
    },
  },
};

/** 画像の文字認識のページ（/ocr/ と /ja/ocr/）の文言。改行をつなぐ決め方は、PDF のときと同じ。 */
const ocr: Record<Lang, TopicMessages> = {
  en: {
    title: 'Pastable. — Free image to text OCR, with vertical Japanese',
    description:
      'Turn photos, screenshots and scanned PDFs into text you can copy. Free OCR for English and Japanese, including vertical text. Runs in your browser.',
    tagline: 'Turn photos, screenshots and scanned PDFs into text you can paste.',
    inputPlaceholder: 'Drop an image or a scanned PDF, or paste a screenshot.',
    about: {
      heading: 'Turn images and scans into text that pastes cleanly',
      lead: [
        'Text in a photo, a screenshot or a scanned PDF cannot be selected or copied. Text recognition (OCR) gets the characters out, but usually as one short line for every line of the page.',
        'Pastable. reads the text in the image, then joins the lines that were only wrapped by the page, so you get paragraphs. It reads English and Japanese, including vertical Japanese. Images are processed inside your browser and are never uploaded.',
      ],
      demo: {
        label: 'Example: lines read from an image, before and after cleaning up',
        slider: en.about.demo.slider,
        mono: false,
        before: [
          'Text in a photo or a scan cannot be',
          'selected. Text recognition turns it',
          'into characters, with a line break',
          'for every line of the page.',
          '',
          'Joining those lines gives you',
          'paragraphs you can paste anywhere.',
        ],
        after:
          'Text in a photo or a scan cannot be selected. Text recognition turns it into characters, with a line break for every line of the page.\n\nJoining those lines gives you paragraphs you can paste anywhere.',
      },
      cases: [
        [
          'Paper documents and book pages',
          'Turn a scan or a photo of a page into text you can edit, already shaped into paragraphs for quoting or note-taking.',
        ],
        [
          'Vertical Japanese text',
          'Pages set vertically, as in Japanese books and magazines, are read in reading order.',
        ],
        [
          'Text in a screenshot',
          'Paste a screenshot with ⌘V (Ctrl+V) to get the text out of a screen you can’t copy from.',
        ],
        [
          'Scanned PDFs',
          'Pages with no text layer are read with OCR, page by page. Pages that already have text are used as they are.',
        ],
      ],
      nav: ['Getting text out of a photo, a screenshot or a scanned PDF?', 'Read the text in an image (OCR)'],
      steps: [
        'Drop an image or a PDF, or paste a screenshot with ⌘V (Ctrl+V). You can add several files.',
        'When recognition finishes, the cleaned-up text appears on the right. You can edit it there.',
        en.about.steps[2],
      ],
      rulesIntro:
        'Text recognition reports where each line sits and how large it is. Pastable. uses that, just as it does for a PDF, to decide which breaks to join.',
      rules: en.about.rules,
      faq: [
        [
          'Are my images uploaded anywhere?',
          'No. Text recognition runs inside your browser. Your images and the recognized text are never sent to a server.',
        ],
        shared(en, 'Does it read Japanese'),
        [
          'Can it read tables?',
          'Yes, when the table is drawn with ruled lines. Each cell is read on its own and the table is written out as a Markdown table. Turn off “Turn ruled tables into Markdown” in the settings to get the cells separated by tabs instead. Tables without ruled lines, and tables with merged cells, are read as ordinary lines of text.',
        ],
        [
          'Which images can it read?',
          'PNG, JPEG, GIF, WebP and BMP images, and PDFs. Screenshots can be pasted straight in with ⌘V (Ctrl+V).',
        ],
        [
          'Which languages does it read?',
          'English and Japanese. Japanese pages are read with NDLOCR-Lite, the model published by the National Diet Library of Japan. Pages in English only are read with Tesseract. Handwriting is not supported.',
        ],
        shared(en, 'Why does the first image'),
        FREE_EN,
      ],
    },
  },
  ja: {
    title: 'Pastable. — 画像の文字起こし（縦書き対応・無料のOCR）',
    description:
      '画像やスキャンしたPDFの文字を読み取り、コピーできる文章にする無料のOCRツール。日本語の縦書きにも対応。処理はブラウザの中だけで行い、画像は送信されません。登録不要。',
    tagline: '画像やスキャンしたPDFの文字を読み取り、貼り付けやすい文章にします。',
    inputPlaceholder: '画像やスキャンしたPDFをドロップするか、スクリーンショットを貼り付けてください。',
    about: {
      heading: '画像やスキャンの文字を、そのまま貼り付けられる文章に',
      lead: [
        '写真に写った書類、スクリーンショット、スキャンしただけのPDFは、文字を選んでコピーすることができません。文字認識（OCR）にかけても、行ごとに改行が入った、こま切れの文章になりがちです。',
        'Pastable.は、画像の文字を読み取ったうえで、紙面の幅で折り返しただけの改行をつなぎ、段落の形に整えます。日本語は、横書きも縦書きも読み取れます。画像はブラウザの中だけで処理し、どこにも送信しません。',
      ],
      demo: {
        label: '整形の例：画像から読み取ったままの行と、整えたあとの文章',
        slider: ja.about.demo.slider,
        mono: false,
        before: [
          '　写真やスキャンの文字は、選ん',
          'でコピーすることができません。',
          '文字認識にかけると、紙面の行ご',
          'とに分かれた文章になります。',
          '　改行をつないで段落の形に戻す',
          'と、そのまま貼り付けられます。',
        ],
        after:
          '　写真やスキャンの文字は、選んでコピーすることができません。文字認識にかけると、紙面の行ごとに分かれた文章になります。\n　改行をつないで段落の形に戻すと、そのまま貼り付けられます。',
      },
      cases: [
        [
          '紙の書類や本のページを文字にするとき',
          'スキャンや写真に写った文章を、編集できる文字に変えられます。段落の形に整うので、そのまま引用やメモに使えます。',
        ],
        ['縦書きの資料を読み取るとき', '書籍や雑誌のような縦書きの紙面も、読む順に文章にします。'],
        [
          'スクリーンショットの文字を取り出すとき',
          'コピーできない画面の文字も、スクリーンショットを⌘V（Ctrl+V）で貼り付けるだけで文字になります。',
        ],
        [
          'スキャンしただけのPDFから文章を取り出すとき',
          '文字の情報をもたないページは、ページごとに文字認識で読み取ります。文字の情報があるページは、そのまま使います。',
        ],
      ],
      nav: ['写真やスクリーンショット、スキャンしたPDFの文字を取り出すとき', '画像の文字を読み取る（OCR）'],
      steps: [
        '画像やPDFをドロップするか、スクリーンショットを⌘V（Ctrl+V）で貼り付けます。複数のファイルも追加できます。',
        '文字認識が終わると、右の「出力」に、整えた文章が表示されます。その場で手直しもできます。',
        ja.about.steps[2],
      ],
      rulesIntro:
        '文字認識では、読み取った行の位置と大きさが分かります。Pastable.は、PDFのときと同じように、これを手がかりに、改行をつなぐか残すかを判断します。',
      rules: ja.about.rules,
      faq: [
        [
          '画像は、どこかに送信されますか？',
          'いいえ。文字認識はブラウザの中で行います。画像や読み取った文章がサーバーに送信されることはありません。',
        ],
        shared(ja, '縦書きの文章も'),
        [
          '表は読み取れますか？',
          '罫線で囲まれた表は、セルごとに読み取って、Markdownの表にします。設定の「罫線の表をMarkdownの表にする」を切ると、セルをタブで区切ります。罫線のない表や、セルが結合された表は、ふつうの文章として読み取ります。',
        ],
        [
          'どんな画像を読み込めますか？',
          'PNG・JPEG・GIF・WebP・BMPの画像と、PDFです。スクリーンショットは、⌘V（Ctrl+V）でそのまま貼り付けられます。',
        ],
        [
          '対応している言語は？',
          '日本語と英語です。日本語の紙面は、国立国会図書館が公開しているNDLOCR-Liteで読み取ります。英語だけの紙面は、Tesseractで読み取ります。手書きの文字には対応していません。',
        ],
        shared(ja, 'はじめて画像を'),
        FREE_JA,
      ],
    },
  },
};

const withTopic = (base: Messages, over: TopicMessages): Messages => ({
  ...base,
  ...over,
  about: { ...base.about, ...over.about },
});

const byTopic: Record<Topic, Record<Lang, Messages>> = {
  pdf: messages,
  terminal: { en: withTopic(en, terminal.en), ja: withTopic(ja, terminal.ja) },
  ocr: { en: withTopic(en, ocr.en), ja: withTopic(ja, ocr.ja) },
};

/** その言語・その主題のページの文言。 */
export const messagesOf = (lang: Lang, topic: Topic = 'pdf'): Messages => byTopic[topic][lang];

/** 言語の選択肢。それぞれの言語での呼び名で示す。 */
export const languages: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
];

const STORAGE_KEY = 'pastable:lang';

/**
 * 最初に表示する言語。アドレスが言語を決めていれば（/ja/）それに従う。
 * / では、前に選んだ言語があればそれを、なければブラウザの言語設定に合わせる（日本語以外は英語）。
 * index.html の先頭のスクリプトも、同じ決め方をしている。
 */
export function initialLang(): Lang {
  const fixed = typeof location === 'undefined' ? null : pathLang(location.pathname);
  if (fixed) return fixed;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ja') return saved;
  } catch {
    // 読めなければブラウザの設定に従う
  }
  const preferred = typeof navigator === 'undefined' ? '' : (navigator.languages?.[0] ?? navigator.language ?? '');
  return preferred.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

/** 最初に表示する主題。アドレスで決まる（/terminal/ は端末からコピーした文章のページ、/ocr/ は画像の文字認識のページ）。 */
export const initialTopic = (): Topic => (typeof location === 'undefined' ? 'pdf' : pathTopic(location.pathname));

const I18nContext = createContext<{
  lang: Lang;
  setLang: (lang: Lang) => void;
  topic: Topic;
  setTopic: (topic: Topic) => void;
  t: Messages;
}>({
  lang: 'en',
  setLang: () => {},
  topic: 'pdf',
  setTopic: () => {},
  t: en,
});

export function I18nProvider({
  initial,
  topic: fixedTopic,
  children,
}: {
  initial?: Lang;
  topic?: Topic;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(() => initial ?? initialLang());
  const [topic, setTopicState] = useState<Topic>(() => fixedTopic ?? initialTopic());
  const t = messagesOf(lang, topic);

  // ページの言語・タイトル・説明・アドレスも、選んだ言語と主題に合わせる
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', urlOf(lang, topic));
    for (const link of document.querySelectorAll('link[rel="alternate"][hreflang]')) {
      const hreflang = link.getAttribute('hreflang');
      link.setAttribute('href', urlOf(hreflang === 'ja' ? 'ja' : 'en', topic));
    }
    // アドレスは書き換えるだけで、読み込み直さない（入力した内容を残すため）
    try {
      const { pathname, search, hash } = location;
      const path = pathOf(lang, topic);
      if (isPage(pathname) && pathname !== path) history.replaceState(history.state, '', path + search + hash);
    } catch {
      // 書き換えられなくても、表示は切り替わる
    }
  }, [lang, topic, t]);

  // 「戻る」「進む」で、ほかの主題のページへ移ったとき（下の setTopic が履歴に足したもの）
  useEffect(() => {
    const sync = () => {
      setTopicState(pathTopic(location.pathname));
      const fixed = pathLang(location.pathname);
      if (fixed) setLangState(fixed);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  /** ほかの主題のページへ移る。読み込み直さずに切り替え（入力した内容を残すため）、履歴には 1 つ足す（「戻る」で戻れる）。 */
  const setTopic = (next: Topic) => {
    if (next === topic) return;
    try {
      if (isPage(location.pathname)) history.pushState(null, '', pathOf(lang, next));
    } catch {
      // 履歴に足せなくても、表示は切り替わる
    }
    setTopicState(next);
  };

  const setLang = (next: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 保存できなくても、このページを開いているあいだは切り替わる
    }
    setLangState(next);
  };

  return <I18nContext.Provider value={{ lang, setLang, topic, setTopic, t }}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
