/** アプリの名前：最後のピリオドまでが名前（「Pastable.」）。どこでも、ピリオドを省かずに書く。 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pages } from '../src/entry-server';
import { messages } from '../src/i18n';
import { APP_NAME } from '../src/name';

/** 名前の、ピリオドを除いた部分。 */
const STEM = APP_NAME.slice(0, -1);

/** フォルダの中のファイルを、下の階層まですべて挙げる。 */
const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });

describe('アプリの名前', () => {
  it('名前は「Pastable.」。最後のピリオドまでが名前', () => {
    expect(APP_NAME).toBe('Pastable.');
  });

  it('ピリオドのない書き方は、コード・文言・ドキュメントのどこにもない', () => {
    const files = [
      'index.html',
      'README.md',
      'TRADEMARKS.md',
      'package.json',
      'public/site.webmanifest',
      ...['src', 'tests', 'scripts', 'brand'].flatMap(filesIn).filter((path) => /\.(tsx?|mjs|css|html|md)$/.test(path)),
    ];
    expect(files.length).toBeGreaterThan(60);
    const bare = new RegExp(`${STEM}(?!\\.)`);
    const found = files.flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        // 画面の部品の名前（識別子）は、名前そのものではないので除く
        .map((line) => line.replace(`function ${STEM}()`, '').replace(`<${STEM} />`, ''))
        .flatMap((line, i) => (bare.test(line) ? [`${path}:${i + 1}: ${line.trim().slice(0, 80)}`] : [])),
    );
    expect(found).toEqual([]);
  });

  it('ページの題と、検索エンジンや SNS に渡す名前も「Pastable.」', () => {
    for (const [lang, t] of Object.entries(messages)) expect(t.title.startsWith(`${APP_NAME} — `), lang).toBe(true);
    const html = readFileSync('index.html', 'utf8');
    for (const name of ['application-name', 'apple-mobile-web-app-title']) {
      expect(html).toContain(`<meta name="${name}" content="${APP_NAME}" />`);
    }
    expect(html).toContain(`<meta property="og:site_name" content="${APP_NAME}" />`);
    const manifest = JSON.parse(readFileSync('public/site.webmanifest', 'utf8'));
    expect([manifest.name, manifest.short_name]).toEqual([APP_NAME, APP_NAME]);
    for (const page of pages()) {
      const data = JSON.parse(page.head.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? '{}');
      const names = (data['@graph'] as { '@type': string; name?: string }[])
        .filter((node) => ['WebSite', 'WebApplication'].includes(node['@type']))
        .map((node) => node.name);
      expect(names, page.path).toEqual([APP_NAME, APP_NAME]);
      expect(page.head, page.path).toContain(`<title>${APP_NAME} — `);
    }
  });
});
