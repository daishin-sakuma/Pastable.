/** アプリに表示する、主な第三者ソフトウェア・書体のライセンス表記。全文は third-party-licenses.txt にある。 */
export interface Notice {
  name: string;
  /** 何に使っているか */
  use: { en: string; ja: string };
  license: string;
  copyright: string;
  url: string;
}

export const notices: Notice[] = [
  {
    name: 'shadcn/ui',
    use: { en: 'UI components', ja: 'UI コンポーネント' },
    license: 'MIT',
    copyright: 'Copyright (c) 2023 shadcn',
    url: 'https://ui.shadcn.com',
  },
  {
    name: 'Radix UI',
    use: { en: 'Accessible UI primitives', ja: 'UI の基礎部品' },
    license: 'MIT',
    copyright: 'Copyright (c) 2022 WorkOS',
    url: 'https://www.radix-ui.com',
  },
  {
    name: 'Tailwind CSS',
    use: { en: 'Styling', ja: 'スタイル' },
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    url: 'https://tailwindcss.com',
  },
  {
    name: 'tw-animate-css',
    use: { en: 'Animation utilities', ja: 'アニメーション' },
    license: 'MIT',
    copyright: 'Copyright (c) 2025 Wombosvideo',
    url: 'https://github.com/Wombosvideo/tw-animate-css',
  },
  {
    name: 'cn',
    use: { en: 'Class name merging', ja: 'クラス名の結合' },
    license: 'MIT',
    copyright: 'Copyright (c) 2026 shadcn',
    url: 'https://github.com/shadcn-ui/cn',
  },
  {
    name: 'class-variance-authority',
    use: { en: 'Component variants', ja: 'コンポーネントのバリエーション' },
    license: 'Apache-2.0',
    copyright: 'Copyright 2022 Joe Bell',
    url: 'https://cva.style',
  },
  {
    name: 'Heroicons',
    use: { en: 'Icons', ja: 'アイコン' },
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    url: 'https://heroicons.com',
  },
  {
    name: 'Figtree',
    use: { en: 'Typeface (Latin), via Fontsource', ja: '書体（欧文）、Fontsource 経由' },
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Figtree Project Authors',
    url: 'https://github.com/erikdkennedy/figtree',
  },
  {
    name: 'Zen Kaku Gothic New',
    use: { en: 'Typeface (Japanese), via Fontsource', ja: '書体（和文）、Fontsource 経由' },
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Zen Kaku Gothic Project Authors',
    url: 'https://github.com/googlefonts/zen-kakugothic',
  },
  {
    name: 'React',
    use: { en: 'UI library', ja: 'UI ライブラリ' },
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://react.dev',
  },
  {
    name: 'PDF.js',
    use: { en: 'Reading PDF files', ja: 'PDF の読み込み' },
    license: 'Apache-2.0',
    copyright: 'Copyright Mozilla Foundation',
    url: 'https://mozilla.github.io/pdf.js/',
  },
  {
    name: 'Tesseract.js',
    use: { en: 'Text recognition (OCR) in the browser', ja: 'ブラウザでの文字認識（OCR）' },
    license: 'Apache-2.0',
    copyright: 'The Tesseract.js authors',
    url: 'https://github.com/naptha/tesseract.js',
  },
  {
    name: 'Tesseract OCR and tessdata',
    use: { en: 'OCR engine and language data, downloaded on first use', ja: '文字認識エンジンと認識用データ（初回利用時にダウンロード）' },
    license: 'Apache-2.0',
    copyright: 'The Tesseract OCR authors',
    url: 'https://github.com/tesseract-ocr/tesseract',
  },
];
