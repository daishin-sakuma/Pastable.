/** 検証用 PDF を pdf.js で読み、復元した文章が元の文章と一致するかを確かめる。 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { extractPdf } from '../src/adapters/pdf';
import { defaultOptions, reflowPages } from '../src/core';

const fixtures = join(__dirname, 'fixtures');
const pdfjsDir = join(__dirname, '..', 'node_modules', 'pdfjs-dist');

async function load(name: string) {
  const data = new Uint8Array(readFileSync(join(fixtures, `${name}.pdf`)));
  const doc = await getDocument({
    data,
    cMapUrl: join(pdfjsDir, 'cmaps') + '/',
    cMapPacked: true,
    standardFontDataUrl: join(pdfjsDir, 'standard_fonts') + '/',
    verbosity: 0,
  }).promise;
  return extractPdf(doc);
}

describe('検証用 PDF から文章を復元する', () => {
  for (const name of ['ja-report', 'ja-plain', 'en-article', 'en-indent', 'ja-two-column', 'ja-mixed']) {
    it(name, async () => {
      const { pages, imagePages } = await load(name);
      const { text } = reflowPages(pages, defaultOptions, 'pdf');
      const expected = readFileSync(join(fixtures, `${name}.expected.txt`), 'utf8');
      if (process.env.PASTABLE_DUMP) {
        mkdirSync(process.env.PASTABLE_DUMP, { recursive: true });
        writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.actual.txt`), text);
      }
      expect(imagePages).toEqual([]);
      expect(text).toBe(expected);
    });
  }
});
