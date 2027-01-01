/**
 * ページを更新したことを、検索エンジンに知らせる（IndexNow。Bing などが対応している。Google は対応していないので、
 * サイトマップの更新日を見てもらう）。公開が済んだあとに、手で実行する：npm run indexnow
 *
 * 知らせるのは、公開されているサイトマップ（/sitemap.xml）に載っている URL。
 * 送り主がこのサイトの持ち主であることは、サイトに置いた鍵のファイル（public/<鍵>.txt）で確かめられる。
 * 鍵は、だれでも読める場所に置くもので、秘密ではない。
 */
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

/** 本番の URL（src/urls.ts の ORIGIN） */
const origin = (await readFile(`${root}src/urls.ts`, 'utf8')).match(
  /^export const ORIGIN = '(https:\/\/[^']+)';$/m,
)?.[1];
if (!origin) throw new Error('src/urls.ts に ORIGIN が見つかりません');

/** 鍵。public/ に、鍵を名前にしたファイル（中身も鍵）を置いてある */
const names = (await readdir(`${root}public`)).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (names.length !== 1) throw new Error('public/ に、鍵のファイル（32 桁の 16 進数 + .txt）がちょうど 1 つ必要です');
const key = names[0].slice(0, -4);
if ((await readFile(`${root}public/${names[0]}`, 'utf8')).trim() !== key) {
  throw new Error(`public/${names[0]} の中身が、ファイルの名前と違います`);
}

const text = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} を取得できません（HTTP ${response.status}）`);
  return response.text();
};

// 鍵のファイルが公開されていなければ、知らせても受け付けられない
const keyLocation = `${origin}/${key}.txt`;
if ((await text(keyLocation)).trim() !== key) throw new Error(`${keyLocation} の中身が、鍵と違います`);

const urlList = [...(await text(`${origin}/sitemap.xml`)).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urlList.length === 0) throw new Error('サイトマップに URL がありません');

const response = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(origin).host, key, keyLocation, urlList }),
});
console.log(`IndexNow: HTTP ${response.status}（${urlList.length} 件）`);
for (const url of urlList) console.log(`  ${url}`);
// 200 は受け付けた、202 は受け取って鍵の確認を待っている
if (response.status !== 200 && response.status !== 202) process.exitCode = 1;
