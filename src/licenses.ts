/** アプリに表示する、主な第三者ソフトウェア・書体のライセンス表記。全文は third-party-licenses.txt にある。 */
export interface Notice {
  name: string;
  /** 何に使っているか */
  use: string;
  license: string;
  copyright: string;
  url: string;
}

export const notices: Notice[] = [
  {
    name: 'shadcn/ui',
    use: 'UI components',
    license: 'MIT',
    copyright: 'Copyright (c) 2023 shadcn',
    url: 'https://ui.shadcn.com',
  },
  {
    name: 'Radix UI',
    use: 'Accessible UI primitives',
    license: 'MIT',
    copyright: 'Copyright (c) 2022 WorkOS',
    url: 'https://www.radix-ui.com',
  },
  {
    name: 'Tailwind CSS',
    use: 'Styling',
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    url: 'https://tailwindcss.com',
  },
  {
    name: 'tw-animate-css',
    use: 'Animation utilities',
    license: 'MIT',
    copyright: 'Copyright (c) 2025 Wombosvideo',
    url: 'https://github.com/Wombosvideo/tw-animate-css',
  },
  {
    name: 'cn',
    use: 'Class name merging',
    license: 'MIT',
    copyright: 'Copyright (c) 2026 shadcn',
    url: 'https://github.com/shadcn-ui/cn',
  },
  {
    name: 'class-variance-authority',
    use: 'Component variants',
    license: 'Apache-2.0',
    copyright: 'Copyright 2022 Joe Bell',
    url: 'https://cva.style',
  },
  {
    name: 'Heroicons',
    use: 'Icons',
    license: 'MIT',
    copyright: 'Copyright (c) Tailwind Labs, Inc.',
    url: 'https://heroicons.com',
  },
  {
    name: 'Figtree',
    use: 'Typeface (Latin), via Fontsource',
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Figtree Project Authors',
    url: 'https://github.com/erikdkennedy/figtree',
  },
  {
    name: 'Zen Kaku Gothic New',
    use: 'Typeface (Japanese), via Fontsource',
    license: 'SIL Open Font License 1.1',
    copyright: 'Copyright 2022 The Zen Kaku Gothic Project Authors',
    url: 'https://github.com/googlefonts/zen-kakugothic',
  },
  {
    name: 'React',
    use: 'UI library',
    license: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://react.dev',
  },
  {
    name: 'PDF.js',
    use: 'Reading PDF files',
    license: 'Apache-2.0',
    copyright: 'Copyright Mozilla Foundation',
    url: 'https://mozilla.github.io/pdf.js/',
  },
  {
    name: 'Tesseract.js',
    use: 'Text recognition (OCR) in the browser',
    license: 'Apache-2.0',
    copyright: 'The Tesseract.js authors',
    url: 'https://github.com/naptha/tesseract.js',
  },
  {
    name: 'Tesseract OCR and tessdata',
    use: 'OCR engine and language data, downloaded on first use',
    license: 'Apache-2.0',
    copyright: 'The Tesseract OCR authors',
    url: 'https://github.com/tesseract-ocr/tesseract',
  },
];
