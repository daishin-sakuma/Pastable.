/**
 * スキャンした文書を読む経路の確認。検証用 PDF の 1 ページ目を画像にし、文字認識してから段落を復元する。
 * 認識用データのダウンロードが必要で時間もかかるので、PASTABLE_OCR=1 のときだけ実行する。
 *   PASTABLE_OCR=1 npx vitest run tests/ocr.e2e.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker } from 'tesseract.js';
import { describe, expect, it } from 'vitest';
import { isMostlyLatin, runsFromOcrLines } from '../src/adapters/ocr';
import { defaultOptions, reflowPages } from '../src/core';

const fixtures = join(__dirname, 'fixtures');
const pdfjsDir = join(__dirname, '..', 'node_modules', 'pdfjs-dist');
const SCALE = 3;

async function renderFirstPage(name: string): Promise<{ png: Buffer; width: number; height: number }> {
  const data = new Uint8Array(readFileSync(join(fixtures, `${name}.pdf`)));
  const doc = await getDocument({
    data,
    cMapUrl: join(pdfjsDir, 'cmaps') + '/',
    cMapPacked: true,
    standardFontDataUrl: join(pdfjsDir, 'standard_fonts') + '/',
    verbosity: 0,
  }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: SCALE });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const factory = (doc as any).canvasFactory;
  const { canvas, context } = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  return { png: canvas.toBuffer('image/png'), width: canvas.width, height: canvas.height };
}

/** 文字の並びがどれだけ一致しているか（2 文字連鎖の一致率）。 */
function similarity(a: string, b: string): number {
  const grams = (s: string) => {
    const t = s.replace(/\s/g, '');
    const set = new Map<string, number>();
    for (let i = 0; i + 1 < t.length; i++) set.set(t.slice(i, i + 2), (set.get(t.slice(i, i + 2)) ?? 0) + 1);
    return set;
  };
  const ga = grams(a);
  const gb = grams(b);
  let hit = 0;
  let total = 0;
  for (const [k, n] of ga) {
    total += n;
    hit += Math.min(n, gb.get(k) ?? 0);
  }
  return total ? hit / total : 0;
}

describe.runIf(process.env.PASTABLE_OCR)('画像を文字認識して段落を復元する', () => {
  for (const name of ['ja-plain', 'en-indent']) {
    it(
      name,
      async () => {
        const { png, width, height } = await renderFirstPage(name);
        const read = async (langs: string[]) => {
          const worker = await createWorker(langs, 1, { cachePath: join(tmpdir(), 'pastable-tessdata') });
          const { data } = await worker.recognize(png, {}, { blocks: true, text: false });
          await worker.terminate();
          return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
        };
        let lines = await read(['jpn', 'eng']);
        if (isMostlyLatin(lines)) lines = await read(['eng']);
        const page = { width: width / SCALE, height: height / SCALE, runs: runsFromOcrLines(lines, SCALE), ocr: true };
        const { text } = reflowPages([page], defaultOptions, 'pdf');
        if (process.env.PASTABLE_DUMP) {
          mkdirSync(process.env.PASTABLE_DUMP, { recursive: true });
          writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.png`), png);
          writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.ocr.txt`), text);
        }
        // 1 ページ目に収まっている段落だけを比べる
        const expected = readFileSync(join(fixtures, `${name}.expected.txt`), 'utf8');
        const paragraphs = text.split('\n').filter((l) => l.trim() !== '');
        const head = expected
          .split('\n')
          .filter((l) => l.trim() !== '')
          .slice(0, paragraphs.length)
          .join('\n');
        expect(similarity(head, text)).toBeGreaterThan(0.85);
      },
      300000,
    );
  }
});
