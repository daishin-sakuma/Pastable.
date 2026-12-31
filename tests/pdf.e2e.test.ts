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
  return open(new Uint8Array(readFileSync(join(fixtures, `${name}.pdf`))));
}

async function open(data: Uint8Array) {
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

/**
 * 和文 1 ページの PDF を、じかに組む（縦組みのフォントは、検証用 PDF を作る道具では使えないため）。
 * encoding は文字コードの対応表の名前（末尾が V なら縦組み）、content は紙面に置く命令。
 */
function japanesePdf(encoding: string, content: (hex: (text: string) => string) => string): Uint8Array {
  const hex = (text: string) =>
    Array.from(text, (ch) => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  const stream = content(hex);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>',
    `<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3 /Encoding /${encoding} /DescendantFonts [5 0 R] >>`,
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 6 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 6 /FontBBox [-123 -257 1001 910] /ItalicAngle 0 /Ascent 859 /Descent -140 /CapHeight 709 /StemV 69 >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

describe('文字情報をもつ縦書きの PDF', () => {
  const lines = ['文書を紙面に収めるとき、行は版面の', '高さに合わせて折り返される。'];

  it('縦組みのフォントで置かれたページは、画像にして文字認識で読む', async () => {
    const data = japanesePdf('UniJIS-UTF16-V', (hex) =>
      lines.map((line, i) => `BT /F1 12 Tf ${500 - i * 20} 760 Td <${hex(line)}> Tj ET`).join('\n'),
    );
    expect((await open(data)).imagePages).toEqual([1]);
  });

  it('横組みのフォントを下向きに回して置いたページも、同じ', async () => {
    const data = japanesePdf('UniJIS-UTF16-H', (hex) =>
      lines.map((line, i) => `BT /F1 12 Tf 0 -1 1 0 ${500 - i * 20} 760 Tm <${hex(line)}> Tj ET`).join('\n'),
    );
    expect((await open(data)).imagePages).toEqual([1]);
  });

  it('横書きのページは、文字情報から読む。縦書きの行が少し混じっていても変わらない', async () => {
    const data = japanesePdf('UniJIS-UTF16-H', (hex) =>
      [
        ...lines.map((line, i) => `BT /F1 12 Tf 60 ${760 - i * 20} Td <${hex(line)}> Tj ET`),
        // 紙面の端に、下向きに回して置いた短い注記
        `BT /F1 8 Tf 0 -1 1 0 570 760 Tm <${hex('縦に置いた注記である')}> Tj ET`,
      ].join('\n'),
    );
    const { pages, imagePages } = await open(data);
    expect(imagePages).toEqual([]);
    expect(reflowPages(pages, defaultOptions, 'pdf').text).toBe(lines.join(''));
  });
});
