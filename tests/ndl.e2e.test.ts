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
      ctx.fillText(
        ch,
        x + (punct ? size * 0.55 : 0),
        (column.top ?? 80) + i * size + size / 2 - (punct ? size * 0.55 : 0),
      );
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
  it('縦書き：右の行から読み、折り返しをつなぎ、段落と字下げを保つ', async () => {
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
  }, 300000);

  it('縦書き：句読点のない挨拶状は行ごとに改行し、行の中の空きと、下に寄せた結びの語を保つ', async () => {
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
  }, 300000);

  it('横書き：折り返しをつなぎ、段落と字下げを保つ', async () => {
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
  }, 300000);

  it('横書き：長い行は分けて読み直しても、つなぎ目で字が増えたり減ったりしない', async () => {
    const paragraphs = [
      '文書を紙面に収めるとき、行は版面の幅に合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。そのまま写すと、文の途中に改行が残ってしまう。',
      '段落の切れ目は、行が右端に届かずに終わるかどうかで見分けられる。字下げのように書き手が意図して入れたものは、貼り付けた先にも残る。',
    ];
    const rows: { text: string }[] = [];
    for (const p of paragraphs) {
      const chars = Array.from(`\u3000${p}`);
      for (let i = 0; i < chars.length; i += 42) rows.push({ text: chars.slice(i, i + 42).join('') });
    }
    const text = await read(horizontal(rows, 30, 160 + 42 * 30), 'ndl-long');
    expect(text).toBe(paragraphs.map((p) => `\u3000${p}`).join('\n'));
  }, 300000);

  it('横書き：読点はあるが句点のないカードは行ごとに改行し、漢字のあいだの狭い空きを保つ', async () => {
    const rows = [
      { text: '新年  年賀状をいただいた方へ返信' },
      { text: '当店の商品をお買い上げいただき' },
      { text: '誠にありがとうございます' },
      { text: 'お届けの品がお気に召しましたら、何より幸せです' },
      { text: '素敵なクリスマスをお祈りいたします' },
    ];
    const text = await read(horizontal(rows, 44, 1300), 'ndl-card');
    expect(text).toBe(
      [
        '新年　年賀状をいただいた方へ返信',
        '当店の商品をお買い上げいただき',
        '誠にありがとうございます',
        'お届けの品がお気に召しましたら、何より幸せです',
        '素敵なクリスマスをお祈りいたします',
      ].join('\n'),
    );
  }, 300000);

  it('横書き：濃い地の画面の、小さく薄い箇条書きの印と、半角で読まれる括弧・コロンを復元する', async () => {
    const size = 40;
    const pitch = 84;
    const items = [
      '厚生労働大臣が指定する期間中であること',
      '対象は、感染症の患者またはその疑似症患者',
      '医療機関が、算定する旨を届け出ていること',
    ];
    const canvas = createCanvas(1500, 160 + (items.length + 2) * pitch);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${size}px "Hiragino Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d4d4d4';
    ctx.fillText('要件と取扱いを整理すると、次のとおりです。', 60, 80 + size / 2);
    items.forEach((item, i) => {
      const y = 80 + (i + 1) * pitch + size / 2;
      ctx.fillStyle = '#565656';
      ctx.beginPath();
      ctx.arc(84, y, 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#d4d4d4';
      ctx.fillText(item, 140, y);
    });
    ctx.fillText('根拠：入院基本料（一般病棟）の留意事項通知。', 60, 80 + (items.length + 1) * pitch + size / 2);
    const text = await read(canvas, 'ndl-bullets');
    expect(text).toBe(
      [
        '要件と取扱いを整理すると、次のとおりです。',
        ...items.map((item) => `・${item}`),
        '根拠：入院基本料（一般病棟）の留意事項通知。',
      ].join('\n'),
    );
  }, 300000);

  it('欧文だけの紙面は、途中で読むのをやめて、欧文に向いた認識に任せる', async () => {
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
  }, 300000);
});
