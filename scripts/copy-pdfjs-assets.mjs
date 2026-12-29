// pdf.js が実行時に読む補助ファイル（文字コード対応表・標準フォント・画像デコーダ）を public/pdfjs へ写す。
// 開発サーバーの起動前とビルド前に自動で実行される。
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', 'pdfjs-dist');
const to = join(root, 'public', 'pdfjs');
mkdirSync(to, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(from, dir), join(to, dir), { recursive: true });
}
console.log('pdf.js の補助ファイルを public/pdfjs に写しました');
