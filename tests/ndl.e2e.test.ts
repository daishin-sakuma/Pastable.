/**
 * NDLOCR-Lite のモデルを実際に動かして、画像から文章を復元するところまでを確かめる。
 * モデル（約 157MB）が必要なので、PASTABLE_NDL_MODELS に置き場所（model と config のあるフォルダ。
 * ndl-lab/ndlocr-lite の src）を渡したときだけ実行する。
 *   PASTABLE_NDL_MODELS=/path/to/ndlocr-lite/src npx vitest run tests/ndl.e2e.test.ts
 */
import { createCanvas } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mostlyLatin, readLines } from '../src/adapters/ndl/pipeline';
import { pageFromNdlLines } from '../src/adapters/ocr';
import { defaultOptions, reflowPages } from '../src/core';
import { createSurface, getEngine, modelDir } from './ndl-helper';

const FONT = '"Hiragino Mincho ProN", "Hiragino Sans", serif';

function blank(width: number, height: number) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#111';
  return { canvas, ctx };
}

/** 縦書きの画像を作る。columns は右の行から順に。全角の空白はそのまま 1 字ぶん空ける。 */
function vertical(columns: { text: string; top?: number }[], size: number, height: number): Canvas {
  const pitch = Math.round(size * 1.8);
  const width = 160 + columns.length * pitch;
  const { canvas, ctx } = blank(width, height);
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  columns.forEach((column, c) => {
    const x = width - 80 - c * pitch - size / 2;
    Array.from(column.text).forEach((ch, i) => {
      // 句読点は、縦書きでは字の枠の右上に寄せる
      const punct = ch === '、' || ch === '。';
      ctx.fillText(ch, x + (punct ? size * 0.55 : 0), (column.top ?? 80) + i * size + size / 2 - (punct ? size * 0.55 : 0));
    });
  });
  return canvas;
}

function horizontal(rows: { text: string; left?: number }[], size: number, width: number, font = FONT): Canvas {
  const pitch = Math.round(size * 1.8);
  const { canvas, ctx } = blank(width, 160 + rows.length * pitch);
  ctx.font = `${size}px ${font}`;
  ctx.textBaseline = 'middle';
  rows.forEach((row, r) => ctx.fillText(row.text, row.left ?? 80, 80 + r * pitch + size / 2));
  return canvas;
}

async function read(canvas: Canvas, name: string) {
  if (process.env.PASTABLE_DUMP) {
    mkdirSync(process.env.PASTABLE_DUMP, { recursive: true });
    writeFileSync(join(process.env.PASTABLE_DUMP, `${name}.png`), canvas.toBuffer('image/png'));
  }
  const lines = await readLines(canvas, canvas.width, canvas.height, await getEngine(), {
    createSurface,
    proceed: (sample) => !mostlyLatin(sample),
  });
  if (!lines) return null;
  return reflowPages([pageFromNdlLines(lines, canvas.width, canvas.height)], defaultOptions, 'pdf').text;
}

describe.runIf(modelDir)('NDLOCR-Lite で画像を読んで文章を復元する', () => {
  it(
    '縦書き：右の行から読み、折り返しをつなぎ、段落と字下げを保つ',
    async () => {
      const paragraphs = [
        '文書を紙面に収めるとき、行は版面の高さに合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。',
        '段落の切れ目は、行が下端に届かずに終わるかどうかで見分けられる。字下げのように書き手が意図して入れたものは、貼り付けた先にも残る。',
      ];
      const columns: { text: string }[] = [];
      for (const p of paragraphs) {
        const chars = Array.from(`\u3000${p}`);
        for (let i = 0; i < chars.length; i += 20) columns.push({ text: chars.slice(i, i + 20).join('') });
      }
      const text = await read(vertical(columns, 48, 160 + 20 * 48), 'ndl-vertical');
      expect(text).toBe(paragraphs.map((p) => `\u3000${p}`).join('\n'));
    },
    300000,
  );

  it(
    '縦書き：句読点のない挨拶状は行ごとに改行し、行の中の空きと、下に寄せた結びの語を保つ',
    async () => {
      const size = 44;
      const columns = [
        { text: '拝啓　このたびは格別のお引き立てを賜り' },
        { text: '誠にありがとうございます' },
        { text: '今後とも変わらぬご愛顧のほど' },
        { text: '心よりお願い申し上げます' },
        { text: '敬具', top: 80 + 16 * size },
        { text: '令和　　年　　月', top: 80 + size },
      ];
      const text = await read(vertical(columns, size, 160 + 19 * size), 'ndl-greeting');
      expect(text).toBe(
        [
          '拝啓　このたびは格別のお引き立てを賜り',
          '誠にありがとうございます',
          '今後とも変わらぬご愛顧のほど',
          '心よりお願い申し上げます',
          '敬具',
          '\u3000令和　　年　　月',
        ].join('\n'),
      );
    },
    300000,
  );

  it(
    '横書き：折り返しをつなぎ、段落と字下げを保つ',
    async () => {
      const paragraphs = [
        '文書を紙面に収めるとき、行は版面の幅に合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。',
        '段落の切れ目は、行が右端に届かずに終わるかどうかで見分けられる。',
      ];
      const rows: { text: string }[] = [];
      for (const p of paragraphs) {
        const chars = Array.from(`\u3000${p}`);
        for (let i = 0; i < chars.length; i += 24) rows.push({ text: chars.slice(i, i + 24).join('') });
      }
      const text = await read(horizontal(rows, 40, 160 + 24 * 40), 'ndl-horizontal');
      expect(text).toBe(paragraphs.map((p) => `\u3000${p}`).join('\n'));
    },
    300000,
  );

  it(
    '欧文だけの紙面は、途中で読むのをやめて、欧文に向いた認識に任せる',
    async () => {
      const rows = [
        'When a document is laid out on a page, each line is',
        'broken to fit the width of the text block. These breaks',
        'exist for the reader and carry no meaning of their own.',
        'Copying text out of a PDF often preserves every one.',
        'The result is a paragraph chopped into short pieces',
        'that must be repaired by hand before it can be used.',
        'Good tools stay out of the way and hand back the result.',
      ].map((text) => ({ text }));
      expect(await read(horizontal(rows, 36, 1100, 'Helvetica, Arial, sans-serif'), 'ndl-latin')).toBeNull();
    },
    300000,
  );
});
