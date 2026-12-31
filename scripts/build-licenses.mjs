// 配布物に含まれる第三者のソフトウェア・書体のライセンス全文を 1 つのファイルにまとめ、
// public/third-party-licenses.txt として配信する。アプリの「Licenses」から開ける。
// 対象は package-lock.json の本番依存すべてと、ビルド時に CSS を出力するパッケージ。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));

// 開発依存だが、生成した CSS やコンポーネントのコードが配布物に入るもの
const BUILD_TIME = ['tailwindcss', 'shadcn'];

// パッケージとしてではなく、コードを写して使っているもの
const COPIED = [
  {
    name: 'Loading UI (Ripple)',
    license: 'MIT',
    source: 'https://github.com/turbostarter/loading-ui',
    file: 'src/components/loading-ui/LICENSE.md',
  },
];

// パッケージ直下以外にライセンスファイルを持つもの（pdf.js が同梱する対応表・書体・デコーダ）
const EXTRA_DIRS = { 'pdfjs-dist': ['cmaps', 'standard_fonts', 'wasm', 'iccs'] };

const isLicenseFile = (name) => /^(licen[sc]e|copying|notice)/i.test(name);

// パッケージの名前と、それが置かれている場所。場所は package-lock.json のキー（実際のディレクトリ）から取る。
// 同じ名前のパッケージが、別の版で入れ子の node_modules に入ることがある。名前だけから最上位の場所を開くと、
// 配布物に入っている版とは別の版のライセンスを載せてしまう
const nameOf = (key) => key.replace(/^.*node_modules\//, '');
const packages = BUILD_TIME.map((name) => ({ name, key: `node_modules/${name}` }));
for (const [key, info] of Object.entries(lock.packages)) {
  if (!key || info.dev || info.devOptional || info.optional) continue;
  packages.push({ name: nameOf(key), key });
}
packages.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

const sections = [];
const listed = new Set();
for (const { name, key } of packages) {
  const dir = join(root, key);
  if (!existsSync(dir)) continue;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  // 同じ版が何か所かに入っていても、載せるのは 1 度
  if (listed.has(`${name}@${pkg.version}`)) continue;
  listed.add(`${name}@${pkg.version}`);
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const texts = [];
  for (const sub of ['', ...(EXTRA_DIRS[name] ?? [])]) {
    const d = join(dir, sub);
    if (!existsSync(d)) continue;
    for (const file of readdirSync(d).filter(isLicenseFile).sort()) {
      texts.push(`--- ${join(sub, file)} ---\n\n${readFileSync(join(d, file), 'utf8').trim()}`);
    }
  }
  sections.push(
    [
      '='.repeat(78),
      `${name} ${pkg.version}`,
      `License: ${pkg.license ?? 'see below'}`,
      pkg.homepage || repo ? `Source: ${pkg.homepage ?? repo}` : null,
      '='.repeat(78),
      '',
      texts.length ? texts.join('\n\n') : `(This package ships no license file. It is distributed under ${pkg.license}.)`,
    ]
      .filter((line) => line !== null)
      .join('\n'),
  );
}

for (const item of COPIED) {
  sections.push(
    [
      '='.repeat(78),
      `${item.name} (copied into the source)`,
      `License: ${item.license}`,
      `Source: ${item.source}`,
      '='.repeat(78),
      '',
      readFileSync(join(root, item.file), 'utf8').trim(),
    ].join('\n'),
  );
}

const header = `Third-party notices for Pastable.

Pastable. itself is released under the MIT License (see /LICENSE in the source
repository, or the Licenses dialog in the app).

This file lists the third-party software and fonts that are distributed with,
or loaded by, the app, together with their license texts. It is generated at
build time from the installed packages.

Downloaded at run time, on first use of text recognition (OCR) for Japanese,
from the ndl-lab/ndlocr-lite repository on GitHub:
  - NDLOCR-Lite models and character list, by the National Diet Library,
    Japan - used unmodified - Creative Commons Attribution 4.0 International
    (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
    Source: https://github.com/ndl-lab/ndlocr-lite
    The layout model uses a backbone distilled from DINOv3, so its use is
    also subject to the DINOv3 License:
    https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md
    The model architectures are DEIMv2 and PARSeq (Apache License 2.0).

Downloaded at run time, on first use of text recognition (OCR), from the
jsDelivr CDN:
  - Tesseract language data for English and Japanese (tessdata) -
    Apache License 2.0, https://github.com/tesseract-ocr/tessdata
  The programs that read it (the tesseract.js worker and tesseract.js-core,
  a WebAssembly build of the Tesseract OCR engine) are served with the app
  and are listed below.
`;

const out = join(root, 'public');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'third-party-licenses.txt'), `${header}\n${sections.join('\n\n\n')}\n`);
console.log(`ライセンス一覧を public/third-party-licenses.txt に書き出しました（${sections.length} 件）`);
