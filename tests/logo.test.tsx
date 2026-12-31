/** ロゴとアイコン：元の図柄（P と、その中の「Pastable.」の文字）を、どこでも欠かさずに使う。 */
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Logo } from '../src/components/logo';
import { pages } from '../src/entry-server';

/** SVG の中の、図形の輪郭（d）の並び。 */
const shapes = (svg: string) => [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);

/** 元の図柄：P の形と、「Pastable.」の文字 */
const [p, wordmark] = shapes(readFileSync('brand/mark.svg', 'utf8'));

describe('ロゴとアイコン', () => {
  it('元の図柄は、P の形と「Pastable.」の文字の 2 つからなる', () => {
    expect(shapes(readFileSync('brand/mark.svg', 'utf8'))).toHaveLength(2);
    // 文字は 9 つ（P a s t a b l e .）。輪郭にしてあるので、文字ごとに「Z」で閉じた形が並ぶ
    expect(wordmark.split('Z').length - 1).toBeGreaterThanOrEqual(9);
  });

  it('画面のロゴは、スクワークルの中に P と「Pastable.」の文字を置く。文字は省かない', () => {
    const [, ...mark] = shapes(renderToStaticMarkup(<Logo />));
    expect(mark).toEqual([p, wordmark]);
  });

  it('ファビコンとアイコンの SVG にも、「Pastable.」の文字がある', () => {
    for (const file of ['public/favicon.svg', 'brand/icon.svg']) {
      const [, ...mark] = shapes(readFileSync(file, 'utf8'));
      expect(mark, file).toEqual([p, wordmark]);
    }
    // OG 画像の元
    expect(readFileSync('brand/og.html', 'utf8').replace(/\s+/g, ' ')).toContain(wordmark.slice(0, 80));
  });

  it('図柄の大きさと位置は、画面のロゴ・ファビコン・アイコン・OG 画像でそろっている', () => {
    const places = (svg: string) => [...svg.matchAll(/transform="([^"]+)"/g)].map((m) => m[1]);
    const logo = places(renderToStaticMarkup(<Logo />));
    expect(logo).toHaveLength(2);
    for (const file of ['public/favicon.svg', 'brand/icon.svg', 'brand/og.html']) {
      expect(places(readFileSync(file, 'utf8')), file).toEqual(logo);
    }
  });

  it('書き出した HTML に出るロゴは、どれも文字入り', () => {
    for (const { body } of pages()) {
      const logos = [...body.matchAll(/<svg[^>]*viewBox="0 0 1024 1024".*?<\/svg>/gs)].map((m) => m[0]);
      // 見出し・説明の冒頭（大きく出すもの）・例のつまみ・いちばん下
      expect(logos).toHaveLength(4);
      for (const logo of logos) expect(shapes(logo).slice(1)).toEqual([p, wordmark]);
    }
  });
});
