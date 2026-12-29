/**
 * スキャンした文書を読む経路の確認。検証用 PDF の 1 ページ目を画像にし、文字認識してから段落を復元する。
 * 認識用データのダウンロードが必要で時間もかかるので、PASTABLE_OCR=1 のときだけ実行する。
 *   PASTABLE_OCR=1 npx vitest run tests/ocr.e2e.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PSM, createWorker } from 'tesseract.js';
import type { Worker } from 'tesseract.js';
import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { VERTICAL_LANGS, readPage } from '../src/adapters/ocr';
import type { OcrReader } from '../src/adapters/ocr';
import { guessVertical, invertDarkRegions } from '../src/adapters/preprocess';
import { defaultOptions, reflowPages } from '../src/core';

const fixtures = join(__dirname, 'fixtures');
const pdfjsDir = join(__dirname, '..', 'node_modules', 'pdfjs-dist');
const SCALE = 3;

async function renderFirstPage(
  name: string,
): Promise<{ png: Buffer; width: number; height: number; pixels: { data: Uint8ClampedArray; width: number; height: number } }> {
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
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return { png: canvas.toBuffer('image/png'), width: canvas.width, height: canvas.height, pixels };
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

/** アプリと同じ流れで、PNG の画像を認識して段落を復元する。 */
async function recognizePng(png: Buffer, width: number, height: number, pixels: { data: Uint8ClampedArray; width: number; height: number }, unit: number) {
  const workers = new Map<string[], Worker>();
  const read: OcrReader = async (langs, rectangle) => {
    let worker = workers.get(langs);
    if (!worker) {
      worker = await createWorker(langs, 1, { cachePath: join(tmpdir(), 'pastable-tessdata') });
      if (langs === VERTICAL_LANGS) await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK_VERT_TEXT });
      workers.set(langs, worker);
    }
    const { data } = await worker.recognize(png, rectangle ? { rectangle } : {}, { blocks: true, text: false });
    return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  };
  try {
    const direction = guessVertical(pixels);
    const page = await readPage(read, { width, height }, [], direction, unit);
    return { direction, text: reflowPages([page], defaultOptions, 'pdf').text };
  } finally {
    for (const worker of workers.values()) await worker.terminate();
  }
}

describe.runIf(process.env.PASTABLE_OCR)('画像を文字認識して段落を復元する', () => {
  for (const name of ['ja-plain', 'en-indent']) {
    it(
      name,
      async () => {
        const { png, width, height, pixels } = await renderFirstPage(name);
        const { direction, text } = await recognizePng(png, width, height, pixels, SCALE);
        expect(direction.vertical).toBe(false);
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

  it(
    '縦書きの画像を、右の行から順に読んで段落にまとめる',
    async () => {
      // 1 行 20 字の縦書きを組む。2 つの段落（どちらも 1 字下げで始まる）
      const paragraphs = [
        '文書を紙面に収めるとき、行は版面の高さに合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。',
        '段落の切れ目は、行が下端に届かずに終わっているかどうかで見分けられる。字下げのように書き手が意図して入れたものは、貼り付けた先にも残る。',
      ];
      const SIZE = 48;
      const PER_LINE = 20;
      const columns: string[] = [];
      for (const p of paragraphs) {
        const chars = Array.from(`\u3000${p}`);
        for (let i = 0; i < chars.length; i += PER_LINE) columns.push(chars.slice(i, i + PER_LINE).join(''));
      }
      const pitch = Math.round(SIZE * 1.8);
      const width = 160 + columns.length * pitch;
      const height = 160 + PER_LINE * SIZE;
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#111';
      ctx.font = `${SIZE}px "Hiragino Mincho ProN", "Hiragino Sans", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      columns.forEach((column, c) => {
        const x = width - 80 - c * pitch - SIZE / 2;
        Array.from(column).forEach((ch, i) => {
          // 句読点は、縦書きでは升目の右上に寄せる
          const punct = ch === '、' || ch === '。';
          ctx.fillText(ch, x + (punct ? SIZE * 0.55 : 0), 80 + i * SIZE + SIZE / 2 - (punct ? SIZE * 0.55 : 0));
        });
      });
      const png = canvas.toBuffer('image/png');
      const pixels = ctx.getImageData(0, 0, width, height);
      invertDarkRegions(pixels);
      const { direction, text } = await recognizePng(png, width, height, pixels, 1);
      if (process.env.PASTABLE_DUMP) {
        mkdirSync(process.env.PASTABLE_DUMP, { recursive: true });
        writeFileSync(join(process.env.PASTABLE_DUMP, 'vertical.png'), png);
        writeFileSync(join(process.env.PASTABLE_DUMP, 'vertical.ocr.txt'), text);
      }
      expect(direction.vertical).toBe(true);
      expect(text.split('\n')).toHaveLength(2);
      expect(similarity(paragraphs.join('\n'), text)).toBeGreaterThan(0.8);
    },
    300000,
  );
});
