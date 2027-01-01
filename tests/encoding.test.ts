/** テキストファイルの文字コードの見分け。 */
import { describe, expect, it } from 'vitest';
import { decodeText } from '../src/core/encoding';

const bytes = (...values: number[]) => new Uint8Array(values);
/** 「日本語のテキスト」を、それぞれの文字コードで書いたもの */
const SJIS = bytes(0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea, 0x82, 0xcc, 0x83, 0x65, 0x83, 0x4c, 0x83, 0x58, 0x83, 0x67);
const EUC = bytes(0xc6, 0xfc, 0xcb, 0xdc, 0xb8, 0xec, 0xa4, 0xce, 0xa5, 0xc6, 0xa5, 0xad, 0xa5, 0xb9, 0xa5, 0xc8);
const JIS = bytes(
  ...[0x1b, 0x24, 0x42, 0x46, 0x7c, 0x4b, 0x5c, 0x38, 0x6c, 0x24, 0x4e],
  ...[0x25, 0x46, 0x25, 0x2d, 0x25, 0x39, 0x25, 0x48, 0x1b, 0x28, 0x42],
);

describe('テキストファイルの文字コード', () => {
  it('UTF-8 は、そのまま読む（BOM は取り除く）', () => {
    const utf8 = new TextEncoder().encode('日本語のテキスト and English');
    expect(decodeText(utf8)).toBe('日本語のテキスト and English');
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, ...utf8))).toBe('日本語のテキスト and English');
    expect(decodeText(bytes())).toBe('');
  });

  it('Shift_JIS、EUC-JP、ISO-2022-JP を見分けて読む', () => {
    expect(decodeText(SJIS)).toBe('日本語のテキスト');
    expect(decodeText(EUC)).toBe('日本語のテキスト');
    expect(decodeText(JIS)).toBe('日本語のテキスト');
  });

  it('Shift_JIS としても EUC-JP としても読める並びは、和文としてもっともらしいほうを選ぶ', () => {
    // 「テスト」（EUC-JP）は、Shift_JIS としては半角カタカナの並びとして読めてしまう
    expect(decodeText(bytes(0xa5, 0xc6, 0xa5, 0xb9, 0xa5, 0xc8))).toBe('テスト');
    // 半角カタカナを含む Shift_JIS の文章
    expect(decodeText(bytes(0x83, 0x65, 0x83, 0x58, 0x83, 0x67, 0xc3, 0xbd, 0xc4, 0x82, 0xc5, 0x82, 0xb7))).toContain(
      'テスト',
    );
  });

  it('BOM の付いた UTF-16 を読む', () => {
    expect(decodeText(bytes(0xff, 0xfe, 0xe5, 0x65, 0x2c, 0x67, 0x41, 0x00))).toBe('日本A');
    expect(decodeText(bytes(0xfe, 0xff, 0x65, 0xe5, 0x67, 0x2c, 0x00, 0x41))).toBe('日本A');
  });

  it('どれとしても読めないときは、読めないところだけを置き換えて、残りを読む', () => {
    expect(decodeText(bytes(0x41, 0xff, 0xff, 0x80, 0x42))).toMatch(/^A.*B$/);
  });

  it('切り替えの印に似た並びのある、ふつうの UTF-8 の文章は、そのまま読む', () => {
    const text = 'color: \u001b[31mred\u001b[0m 日本語';
    expect(decodeText(new TextEncoder().encode(text))).toBe(text);
  });
});
