/** テキストファイルの中身を、文字コードを見分けて文字列にする。 */

/** その文字コードとして読めたら、読んだ文字列。読めない並びがあれば null。 */
function decodeAs(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    // 読めない並びがあった、またはこの環境がその文字コードに対応していない
    return null;
  }
}

/** ISO-2022-JP の切り替えの印（ESC $ B、ESC ( B など）があるか。 */
function hasJisEscape(bytes: Uint8Array): boolean {
  for (let i = 0; i + 2 < bytes.length; i++) {
    if (bytes[i] !== 0x1b) continue;
    const [a, b] = [bytes[i + 1], bytes[i + 2]];
    if ((a === 0x24 && (b === 0x40 || b === 0x42)) || (a === 0x28 && (b === 0x42 || b === 0x4a || b === 0x49)))
      return true;
  }
  return false;
}

/**
 * 和文の文章としての、もっともらしさ。かなと漢字が多いほど高く、半角カタカナが多いほど低い
 * （EUC-JP の文章を Shift_JIS として読むと、半角カタカナだらけになる）。
 */
function likelihood(text: string): number {
  let score = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x3040 && code <= 0x30ff) || (code >= 0x4e00 && code <= 0x9fff)) score += 1;
    else if (code >= 0xff61 && code <= 0xff9f) score -= 2;
  }
  return score;
}

/**
 * バイトの並びを文字列にする。
 * UTF-8（BOM の有無は問わない）、BOM の付いた UTF-16、Shift_JIS、EUC-JP、ISO-2022-JP を見分ける。
 * どれとしても読めないときは、UTF-8 として読み、読めないところは「�」にする。
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const utf8 = decodeAs(bytes, 'utf-8');
  if (utf8 !== null) {
    // ISO-2022-JP は、どのバイトも ASCII の範囲なので、UTF-8 としても読めてしまう
    return (hasJisEscape(bytes) && decodeAs(bytes, 'iso-2022-jp')) || utf8;
  }
  const candidates = ['shift_jis', 'euc-jp']
    .map((encoding) => decodeAs(bytes, encoding))
    .filter((text): text is string => text !== null);
  if (candidates.length === 0) return new TextDecoder().decode(bytes);
  return candidates.reduce((best, text) => (likelihood(text) > likelihood(best) ? text : best));
}
