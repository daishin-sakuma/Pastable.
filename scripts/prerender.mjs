/**
 * ビルドの仕上げ：言語と主題ごとの HTML（dist/index.html、dist/ja/index.html、dist/terminal/index.html、
 * dist/ja/terminal/index.html、dist/ocr/index.html、dist/ja/ocr/index.html）、サイトマップ、robots.txt、
 * llms.txt を書き出す。
 *
 * 画面は JavaScript で描くので、そのままだと HTML の中身は空で、検索エンジンや共有カードの取得には
 * 何のページかが伝わらない。そこで、最初の画面をここで HTML にして入れておく。
 * 題・説明・ほかの言語のページとの対応なども、言語ごとに <head> へ入れる（src/seo.ts）。
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// React を本番用の動きにする（開発用の検査を省く）
process.env.NODE_ENV = 'production';
// Node にも localStorage があるが、保存先を指定していないと触るたびに警告が出る。
// ここでは保存した設定を使わない（どの人にも同じ HTML を出す）ので、ないものとして扱わせる
Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

// 画面のコードを、ビルドの設定のまま Node で動かす（待ち受けはしない）
const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
  logLevel: 'warn',
  optimizeDeps: { noDiscovery: true },
});

/** 置き換える場所がちょうど 1 つあることを確かめてから置き換える（なければ、気づかないまま空のページを出してしまう）。 */
function replaceOnce(html, from, to) {
  if (html.split(from).length !== 2) throw new Error(`index.html に「${from}」がちょうど 1 つ必要です`);
  return html.replace(from, () => to);
}

try {
  const { pages, files } = await vite.ssrLoadModule('/src/entry-server.tsx');
  const template = await readFile(`${dist}index.html`, 'utf8');
  // 和文の書体定義。日本語のページでは、画面のコードを待たずに読み込みを始める（描画は待たせない）
  const fontsJa = (await readdir(`${dist}assets`)).find((name) => /^fonts-ja-.+\.css$/.test(name));
  if (!fontsJa) throw new Error('和文の書体定義（assets/fonts-ja-*.css）が見つかりません');

  // ワードマーク（「Pastable.」）の書体。最初の画面のいちばん上で使うので、CSS を読み終える前から読み込みを始める
  const wordmark = (await readdir(`${dist}assets`)).find((name) => /^nats-latin-400-normal-.+\.woff2$/.test(name));
  if (!wordmark) throw new Error('ワードマークの書体（assets/nats-latin-400-normal-*.woff2）が見つかりません');
  const preload = `<link rel="preload" href="/assets/${wordmark}" as="font" type="font/woff2" crossorigin />`;

  for (const page of pages()) {
    const head =
      page.lang === 'ja'
        ? `${page.head}\n    ${preload}\n    <link rel="stylesheet" href="/assets/${fontsJa}" media="print" onload="this.media='all'" />`
        : `${page.head}\n    ${preload}`;
    let html = replaceOnce(template, '<html lang="en">', `<html lang="${page.lang}">`);
    html = replaceOnce(html, '<!--head-->', head);
    html = replaceOnce(html, '<div id="root"></div>', `<div id="root" data-lang="${page.lang}">${page.body}</div>`);
    await mkdir(`${dist}${page.path.slice(1)}`, { recursive: true });
    await writeFile(`${dist}${page.path.slice(1)}index.html`, html);
    console.log(`  ${page.path}index.html  ${(html.length / 1024).toFixed(1)} kB`);
  }
  for (const [name, text] of Object.entries(files(new Date()))) {
    await writeFile(`${dist}${name}`, text);
    console.log(`  /${name}`);
  }
} finally {
  await vite.close();
}
