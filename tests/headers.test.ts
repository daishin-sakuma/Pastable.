/** 配信のときに付ける応答ヘッダー（vercel.json）。 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const headers: { key: string; value: string }[] = JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers;
const valueOf = (key: string) => headers.find((header) => header.key === key)?.value ?? '';
/** 報告だけの方針（まだ止めない。守れていないものがあれば、ブラウザのコンソールに出る） */
const reported = Object.fromEntries(
  valueOf('Content-Security-Policy-Report-Only')
    .split('; ')
    .map((directive) => [directive.split(' ')[0], directive.split(' ').slice(1)]),
);

describe('Content-Security-Policy', () => {
  it('ほかのサイトの枠の中に出さない・プラグインを使わない・base を書き換えさせない', () => {
    expect(valueOf('Content-Security-Policy')).toBe("frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  });

  it('index.html の先頭のスクリプトを書き換えたら、報告だけの方針のハッシュも書き換える', () => {
    const scripts = [...readFileSync('index.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    const hash = createHash('sha256').update(scripts[0][1]).digest('base64');
    expect(reported['script-src']).toContain(`'sha256-${hash}'`);
  });

  it('日本語のページで、フォントの CSS を後から効かせる onload も、ハッシュで認める', () => {
    const handler = /media="print" onload="([^"]+)"/.exec(readFileSync('scripts/prerender.mjs', 'utf8'))![1];
    const hash = createHash('sha256').update(handler).digest('base64');
    expect(reported['script-src-attr']).toEqual(["'unsafe-hashes'", `'sha256-${hash}'`]);
  });

  it('報告だけの方針：スクリプトは、このサイトと Google のタグだけ。文字列からのコードの実行は認めない', () => {
    expect(reported['default-src']).toEqual(["'self'"]);
    expect(reported['script-src'].filter((source) => !source.startsWith("'sha256-"))).toEqual([
      "'self'",
      "'wasm-unsafe-eval'",
      'https://*.googletagmanager.com',
    ]);
    expect(reported['script-src']).not.toContain("'unsafe-inline'");
    expect(reported['script-src']).not.toContain("'unsafe-eval'");
  });

  it('報告だけの方針：通信する先は、このサイト、認識用のデータの置き場所、Google Analytics だけ', () => {
    expect(reported['connect-src'].filter((source) => source.startsWith('https://'))).toEqual([
      'https://raw.githubusercontent.com',
      'https://cdn.jsdelivr.net',
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://*.googletagmanager.com',
    ]);
  });
});
