// 実行時に読むファイルを、パッケージから public へ写す。開発サーバーの起動前とビルド前に自動で実行される。
// - pdf.js の補助ファイル（文字コード対応表・標準フォント・画像デコーダ）→ public/pdfjs
// - Tesseract のプログラム（スレッドのスクリプトと WebAssembly）→ public/tesseract
//   既定では外部の CDN から取得して実行されるが、このサイトに置いたものだけを動かす（src/adapters/ocr.ts）
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');

const pdfjs = join(root, 'public', 'pdfjs');
mkdirSync(pdfjs, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(modules, 'pdfjs-dist', dir), join(pdfjs, dir), { recursive: true });
}

const tesseract = join(root, 'public', 'tesseract');
mkdirSync(tesseract, { recursive: true });
cpSync(join(modules, 'tesseract.js', 'dist', 'worker.min.js'), join(tesseract, 'worker.min.js'));
// 使うのは LSTM だけの認識なので、その 3 種類（ブラウザが使える命令に合わせて、実行時にどれか 1 つが選ばれる）
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const name = `tesseract-core${variant}-lstm.wasm.js`;
  cpSync(join(modules, 'tesseract.js-core', name), join(tesseract, name));
}

console.log('pdf.js の補助ファイルと Tesseract のプログラムを public に写しました');
