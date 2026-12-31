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
    use: { en: 'UI components', ja: 'UIコンポーネント' },
    license: 'MIT',
    copyright: 'Copyright (c) 2023 shadcn',
    url: 'https://ui.shadcn.com',
  },
  {
    name: 'Radix UI',
    use: { en: 'Accessible UI primitives', ja: 'UIの基礎部品' },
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
    use: { en: 'Animations', ja: 'アニメーション' },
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
    name: 'dnd kit',
    use: { en: 'Reordering files', ja: 'ファイルの並べ替え' },
    license: 'MIT',
    copyright: 'Copyright (c) 2021, Claudéric Demers',
    url: 'https://dndkit.com',
  },
  {
    name: 'Heroicons',
    use: { en: 'Icons', ja: 'アイコン' },
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    url: 'https://heroicons.com',
  },
  {
    name: 'Loading UI',
    use: { en: 'Loading indicator (Ripple)', ja: '読み込み中の表示（Ripple）' },
    license: 'MIT',
    copyright: 'Copyright (c) 2026 Bartosz Zagrodzki',
    url: 'https://www.loading-ui.com',
  },
  {
    name: 'Figtree',
    use: { en: 'Font for Latin text, via Fontsource', ja: '欧文フォント（Fontsource経由）' },
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Figtree Project Authors',
    url: 'https://github.com/erikdkennedy/figtree',
  },
  {
    name: 'NATS',
    use: {
      en: 'Font for the Pastable. wordmark, via Fontsource',
      ja: 'ワードマーク「Pastable.」のフォント（Fontsource経由）',
    },
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright (c) 2012 Silicon Andhra',
    url: 'https://fonts.google.com/specimen/NATS',
  },
  {
    name: 'Zen Kaku Gothic New',
    use: { en: 'Font for Japanese text, via Fontsource', ja: '日本語フォント（Fontsource経由）' },
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Zen Kaku Gothic Project Authors',
    url: 'https://github.com/googlefonts/zen-kakugothic',
  },
  {
    name: 'React',
    use: { en: 'UI library', ja: 'UIライブラリ' },
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://react.dev',
  },
  {
    name: 'PDF.js',
    use: { en: 'Reading PDF files', ja: 'PDFの読み込み' },
    license: 'Apache-2.0',
    copyright: 'Copyright Mozilla Foundation',
    url: 'https://mozilla.github.io/pdf.js/',
  },
  {
    name: 'NDLOCR-Lite',
    use: {
      en: 'Japanese text-recognition (OCR) models by the National Diet Library, Japan. Downloaded unmodified on first use',
      ja: '国立国会図書館による日本語の文字認識（OCR）モデル。改変せずに、初回の利用時にダウンロード',
    },
    license: 'CC BY 4.0',
    copyright: 'National Diet Library, Japan（国立国会図書館）',
    url: 'https://github.com/ndl-lab/ndlocr-lite',
  },
  {
    name: 'DINOv3',
    use: {
      en: 'NDLOCR-Lite’s layout model uses a backbone distilled from DINOv3, so the DINOv3 License also applies',
      ja: 'NDLOCR-Liteのレイアウト認識モデルはDINOv3を蒸留したバックボーンを使っているため、DINOv3 Licenseも適用',
    },
    license: 'DINOv3 License',
    copyright: 'Meta Platforms, Inc.',
    url: 'https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md',
  },
  {
    name: 'DEIMv2, PARSeq',
    use: { en: 'Model architectures used by NDLOCR-Lite', ja: 'NDLOCR-Liteが採用しているモデル構造' },
    license: 'Apache-2.0',
    copyright: 'The DEIMv2 authors; the PARSeq authors',
    url: 'https://github.com/Intellindust-AI-Lab/DEIMv2',
  },
  {
    name: 'ONNX Runtime Web',
    use: { en: 'Runs the recognition models in the browser', ja: '認識モデルをブラウザで実行' },
    license: 'MIT',
    copyright: 'Copyright (c) Microsoft Corporation',
    url: 'https://onnxruntime.ai',
  },
  {
    name: 'Tesseract.js',
    use: { en: 'Text recognition (OCR) for Latin-script text', ja: '欧文の文字認識（OCR）' },
    license: 'Apache-2.0',
    copyright: 'The Tesseract.js authors',
    url: 'https://github.com/naptha/tesseract.js',
  },
  {
    name: 'Tesseract OCR and tessdata',
    use: {
      en: 'OCR engine and language data, downloaded on first use',
      ja: '文字認識エンジンと言語データ（初回の利用時にダウンロード）',
    },
    license: 'Apache-2.0',
    copyright: 'The Tesseract OCR authors',
    url: 'https://github.com/tesseract-ocr/tesseract',
  },
];
