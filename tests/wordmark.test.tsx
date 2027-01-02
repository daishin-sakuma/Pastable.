/** ワードマーク（文字で組んだ「Pastable.」）：元の図柄の中の文字と同じ書体・同じ字間で、画像ではなく文字として出す。 */
import { existsSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Wordmark } from '../src/components/wordmark';
import { pages } from '../src/entry-server';

const css = readFileSync('src/wordmark.css', 'utf8');
/** 1 字ずつ span に入れて、空白を入れずに並べた形。 */
const LETTERS =
  '<span>P</span><span>a</span><span>s</span><span>t</span><span>a</span><span>b</span><span>l</span><span>e</span><span>.</span>';

/**
 * NATS の「Pastable.」の字の寸法（1em = 970 単位）。次の字までの送りと、字の左端・右端（どれも字の原点から）。
 * 書体のファイル（@fontsource/nats の nats-latin-400-normal.woff2）から読み取った値。
 */
const UNITS = 970;
const CAP_HEIGHT = 489;
const GLYPHS: [advance: number, left: number, right: number][] = [
  [479, 68, 449], // P
  [411, 29, 358], // a
  [354, 23, 322], // s
  [293, 28, 287], // t
  [411, 29, 358], // a
  [470, 57, 438], // b
  [192, 57, 135], // l
  [433, 33, 403], // e
  [196, 46, 151], // .
];

/** 元の図柄（brand/mark.svg）の文字の輪郭から、1 字ごとの左端・右端・上端・下端を出す。 */
function lettersOf(d: string) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? [];
  const boxes: { left: number; right: number; top: number; bottom: number }[] = [];
  let i = 0;
  let [x, y, startX, startY] = [0, 0, 0, 0];
  let command = '';
  const next = () => Number(tokens[i++]);
  const visit = () => {
    const box = boxes[boxes.length - 1];
    [box.left, box.right] = [Math.min(box.left, x), Math.max(box.right, x)];
    [box.top, box.bottom] = [Math.min(box.top, y), Math.max(box.bottom, y)];
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++];
    const relative = command === command.toLowerCase();
    const [baseX, baseY] = relative ? [x, y] : [0, 0];
    // 曲線は、端の点だけを見る（書体の輪郭は、いちばん外に出るところに点がある）
    const skip = { C: 4, Q: 2 }[command.toUpperCase()] ?? 0;
    i += skip;
    switch (command.toUpperCase()) {
      case 'M':
        [x, y] = [baseX + next(), baseY + next()];
        [startX, startY] = [x, y];
        boxes.push({ left: x, right: x, top: y, bottom: y });
        command = relative ? 'l' : 'L';
        break;
      case 'H':
        x = baseX + next();
        break;
      case 'V':
        y = baseY + next();
        break;
      case 'Z':
        [x, y] = [startX, startY];
        break;
      default:
        [x, y] = [baseX + next(), baseY + next()];
    }
    visit();
  }
  // 字の中の空き（a や b の内側の輪郭）は、外の輪郭にまとめる
  const letters: typeof boxes = [];
  for (const box of boxes) {
    const outer = letters.find((l) => box.left >= l.left && box.right <= l.right);
    if (!outer) letters.push(box);
  }
  return letters.sort((a, b) => a.left - b.left);
}

/** CSS に書いてある字間（n 番目の字の後ろに足す量。単位は em）。 */
function kerning() {
  const values = Array<number>(9).fill(0);
  for (const [, selectors, value] of css.matchAll(
    /((?:\.wordmark > :nth-child\(\d\),?\s*)+)\{\s*letter-spacing: (-?[\d.]+)em;/g,
  )) {
    for (const [, n] of selectors.matchAll(/nth-child\((\d)\)/g)) values[Number(n) - 1] = Number(value);
  }
  return values;
}

describe('ワードマーク', () => {
  it('「Pastable.」を、画像ではなく文字で出す。1 字ずつ分け、あいだに空白を入れない', () => {
    const html = renderToStaticMarkup(<Wordmark className="text-[25px]" />);
    expect(html).toBe(`<span class="wordmark text-[25px]" translate="no">${LETTERS}</span>`);
    expect(html).not.toMatch(/<svg|<img/);
  });

  it('書体は NATS。自前で配信し、別の書体では出さない', () => {
    expect(css).toMatch(/\.wordmark \{[^}]*font-family: 'NATS', sans-serif;/);
    const [, file] = css.match(/@font-face \{[^}]*font-family: 'NATS';[^}]*src: url\(\.\.\/([^)]+)\)/) ?? [];
    expect(existsSync(file)).toBe(true);
    expect(css).toMatch(/@font-face \{[^}]*font-display: block;/);
    // 字間は CSS に書いた値だけで決める。太字や斜体を作らせない
    expect(css).toMatch(/\.wordmark \{[^}]*font-kerning: none;[^}]*letter-spacing: 0;/s);
    expect(css).toMatch(/\.wordmark \{[^}]*font-weight: 400;[^}]*font-synthesis: none;/s);
  });

  it('字間は、元の図柄の組みと一致する（P −15、a −5、s 0、t +20、a・b・l −10、e −35。単位は 1/1000em）', () => {
    expect(kerning()).toEqual([-0.015, -0.005, 0, 0.02, -0.01, -0.01, -0.01, -0.035, 0]);

    // 元の図柄の輪郭と突き合わせる：CSS の字間で組んだときの 1 字ごとの左端・右端が、輪郭の左端・右端に重なる
    const [, outline] = [...readFileSync('brand/mark.svg', 'utf8').matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
    const letters = lettersOf(outline);
    expect(letters).toHaveLength(9);
    const scale = (letters[0].bottom - letters[0].top) / CAP_HEIGHT;
    let origin = letters[0].left - GLYPHS[0][1] * scale;
    kerning().forEach((kern, n) => {
      const [advance, left, right] = GLYPHS[n];
      // ずれは、元の図柄の座標で 0.01 未満（字間の最小の単位 1/1000em は、この座標で約 0.11）
      expect(Math.abs(origin + left * scale - letters[n].left), `${n + 1} 字目の左端`).toBeLessThan(0.01);
      expect(Math.abs(origin + right * scale - letters[n].right), `${n + 1} 字目の右端`).toBeLessThan(0.01);
      origin += (advance + kern * UNITS) * scale;
    });
    // 字はどれも、同じ基線に並ぶ（丸い字は、基線より少し下にはみ出す）
    for (const letter of letters) expect(letter.bottom - letters[0].bottom).toBeLessThan(6.5 * scale);
  });

  it('選択したときの色は、文字のまわりだけに、ひと続きで付く', () => {
    // 字間を余白（margin）で足すと、字ごとの箱が重なったり離れたりして、選択の色に縦の筋が出る
    expect(css).not.toMatch(/margin[\w-]*:/);
    // NATS は行の上端と下端が文字から大きく離れている（文字サイズの 2 倍あまり）。色の付く範囲を、箱の少し外までに切る
    const [, top, bottom] =
      css.match(/\.wordmark \{[^}]*clip-path: inset\(var\(--wordmark-highlight, -([\d.]+)em 0 -([\d.]+)em\)\);/s) ?? [];
    // 上下は、画面のいちばん上で、下の行（説明の 1 文）に重ならない幅
    expect(Number(top)).toBeGreaterThan(0);
    expect(Number(top)).toBeLessThanOrEqual(0.25);
    expect(Number(bottom)).toBeGreaterThan(0);
    expect(Number(bottom)).toBeLessThanOrEqual(0.2);
    // 左右は、箱の端まで。字はどれも、箱（字の送り）の内側に収まっている
    for (const [advance, left, right] of GLYPHS) {
      expect(left).toBeGreaterThan(0);
      expect(right).toBeLessThan(advance);
    }
  });

  it('作者名と同じ行に並べるところでは、選択したときの色を、行の高さにそろえ、作者名まで途切れさせない', () => {
    const about = readFileSync('src/components/about.tsx', 'utf8');
    // ワードマークが自分で切る範囲を上下に広げ、行の箱で切る
    expect(about).toMatch(
      /<span className="\[clip-path:inset\(0\)\]">\s*(?:\{\/\*[^*]*\*\/\}\s*)?<Wordmark className="text-\[22px\] \[--wordmark-highlight:-2em_0\]" \/>/,
    );
    // あいだは、余白ではなく、広げた空白 1 つで空ける（余白には、選択の色が付かない）
    expect(about).toContain('<span className="[word-spacing:4px]"> </span>');
    // 作者名はリンク。「by」とのあいだも、ふつうの空白 1 つ
    expect(about).toMatch(/<span className="text-xs text-muted-foreground">\s*by\{' '\}/);
    expect(about).toMatch(/<a\s[^>]*href=\{AUTHOR_URL\}[^>]*>\s*Daishin Sakuma\s*<\/a>/);
  });

  it('箱は、大文字の上端から基線までにぴったり合わせる（隣のアイコンや文と、見えている部分でそろえるため）', () => {
    const [, top, bottom] = css.match(/padding: calc\((\d+)em \/ 970\) 0 calc\((\d+)em \/ 970\);/) ?? [];
    // 行の高さを 0 にすると、基線は箱の上端から（行の上端 1294 − 下端 756）÷ 2 だけ下に来る
    expect(css).toMatch(/\.wordmark \{[^}]*line-height: 0;/s);
    expect(Number(bottom)).toBe((1294 - 756) / 2);
    expect(Number(top) + Number(bottom)).toBe(CAP_HEIGHT);
  });

  it('画面のいちばん上の名前と、いちばん下の名前は、ワードマークで出す', () => {
    for (const page of pages()) {
      const heading = page.body.match(/<h1[ >].*?<\/h1>/s)?.[0] ?? '';
      expect(heading, page.path).toContain(`translate="no">${LETTERS}</span>`);
      const footer = page.body.match(/<footer[ >].*?<\/footer>/s)?.[0] ?? '';
      expect(footer, page.path).toContain(`translate="no">${LETTERS}</span>`);
    }
  });

  it('OG 画像の元でも、同じ定義を読み込んで、文字で出す', () => {
    const og = readFileSync('brand/og.html', 'utf8');
    expect(og).toContain('<link rel="stylesheet" href="../src/wordmark.css" />');
    expect(og).toContain(`<span class="wordmark" translate="no">${LETTERS}</span>`);
  });
});
