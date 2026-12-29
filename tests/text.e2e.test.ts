/**
 * PDF ビューアからコピーしたテキスト（紙面の 1 行ごとに改行が入り、字下げや行間の情報は失われている）を
 * 貼り付けた場合に、段落をどこまで復元できるかを確かめる。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { extractPdf } from '../src/adapters/pdf';
import { defaultOptions, reflowText } from '../src/core';
import { layoutPage } from '../src/core/layout';

const fixtures = join(__dirname, 'fixtures');
const pdfjsDir = join(__dirname, '..', 'node_modules', 'pdfjs-dist');

/** PDF ビューアで全選択してコピーしたときのテキストを再現する。 */
async function copiedText(name: string): Promise<string> {
  const data = new Uint8Array(readFileSync(join(fixtures, `${name}.pdf`)));
  const doc = await getDocument({
    data,
    cMapUrl: join(pdfjsDir, 'cmaps') + '/',
    cMapPacked: true,
    standardFontDataUrl: join(pdfjsDir, 'standard_fonts') + '/',
    verbosity: 0,
  }).promise;
  const { pages } = await extractPdf(doc);
  return pages
    .flatMap((p, i) => layoutPage(p, i))
    .map((l) => l.text.trimEnd())
    .join('\n');
}

/** 空行と字下げを除いた段落の並び。 */
const paragraphsOf = (text: string) =>
  text
    .split('\n')
    .map((l) => l.replace(/^\u3000+/, ''))
    .filter((l) => l !== '');

describe('貼り付けたテキストから段落を復元する', () => {
  const cases: [string, number][] = [
    ['ja-report', 0.8],
    ['ja-plain', 0.8],
    ['en-article', 0.8],
    ['en-indent', 0.8],
  ];
  for (const [name, threshold] of cases) {
    it(name, async () => {
      const raw = await copiedText(name);
      const { text } = reflowText(raw, defaultOptions);
      if (process.env.PASTABLE_DUMP) {
        mkdirSync(process.env.PASTABLE_DUMP, { recursive: true });
        writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.copied.txt`), raw);
        writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.pasted.txt`), text);
      }
      const expected = paragraphsOf(readFileSync(join(fixtures, `${name}.expected.txt`), 'utf8'));
      const actual = new Set(paragraphsOf(text));
      const found = expected.filter((p) => actual.has(p)).length;
      expect(found / expected.length).toBeGreaterThanOrEqual(threshold);
    });
  }
});
