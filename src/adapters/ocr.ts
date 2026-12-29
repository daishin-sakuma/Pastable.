/** 画像の文字認識（OCR）。Tesseract をブラウザの中で動かすので、画像は外部に送られない。 */
import type { Worker } from 'tesseract.js';
import { isCJK, median } from '../core/chars';
import type { PageInput, Run } from '../core/types';
import { invertDarkRegions } from './preprocess';
import type { Region } from './preprocess';

interface Bbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface OcrWord {
  text: string;
  bbox: Bbox;
  /** 認識の確からしさ（0〜100） */
  confidence?: number;
}

interface OcrLine {
  bbox: Bbox;
  baseline?: Bbox;
  words: OcrWord[];
}

/** 切り出して認識し直す帯の数の上限（認識のたびに時間がかかるため） */
const MAX_BANDS = 8;

const workers = new Map<string, Promise<Worker>>();
let progressListener: ((ratio: number, status: string) => void) | null = null;

/** 認識モデルは初回だけダウンロードされ、以後はブラウザに保存される。 */
function getWorker(langs: string[]): Promise<Worker> {
  const key = langs.join('+');
  let promise = workers.get(key);
  if (!promise) {
    promise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker(langs, 1, {
        logger: (m) => progressListener?.(m.progress, m.status),
      });
    })();
    promise.catch(() => workers.delete(key));
    workers.set(key, promise);
  }
  return promise;
}

/**
 * 認識結果がほぼ欧文だけかどうか。
 * 日本語と英語を同時に認識させると欧文の精度が落ちるので、欧文の文書は英語だけで認識し直す。
 */
export function isMostlyLatin(lines: OcrLine[]): boolean {
  let cjk = 0;
  let total = 0;
  for (const line of lines) {
    for (const word of line.words) {
      for (const ch of word.text) {
        if (/\s/.test(ch)) continue;
        total++;
        if (isCJK(ch)) cjk++;
      }
    }
  }
  return total >= 20 && cjk / total < 0.1;
}

/** 小さい画像は拡大してから認識する（文字が小さいと精度が落ちるため）。 */
export async function imageToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(3, Math.max(1, 2400 / longest));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

const charCount = (words: OcrWord[]) => words.reduce((n, w) => n + Array.from(w.text.trim()).length, 0);

/** 単語の確からしさの平均（文字数で重みを付ける）。 */
function meanConfidence(words: OcrWord[]): number {
  let sum = 0;
  let count = 0;
  for (const w of words) {
    const n = Array.from(w.text.trim()).length;
    sum += (w.confidence ?? 100) * n;
    count += n;
  }
  return count ? sum / count : 0;
}

const hasLetter = (text: string) => /[\p{L}\p{N}]/u.test(text);

/**
 * 文字ではないもの（飾りの模様・罫線・枠）を読み違えた結果を取り除く。
 * そうした読み違いは、確からしさが低く、本文から離れた位置に短く現れる。
 * 確からしさの低い文字でも本文の一部であることは多いので、本文とつながっている単語は残す。
 */
export function cleanOcrLines(lines: OcrLine[], width: number): OcrLine[] {
  const all = lines.flatMap((l) => l.words).filter((w) => w.text.trim() !== '');
  if (all.length === 0) return [];
  const heights = lines.map((l) => l.bbox.y1 - l.bbox.y0).filter((h) => h > 0);
  const em = median(heights);
  // 全体に不鮮明な画像では基準を下げる（読めた文章まで捨てないように）。
  // 画像の質は、よく読めている側（上位 4 分の 1）の確からしさで測る。飾りの読み違いが多くても下がらない。
  const confidences = all.flatMap((w) => Array.from(w.text.trim()).map(() => w.confidence ?? 100)).sort((a, b) => a - b);
  const quality = confidences[Math.floor(confidences.length * 0.75)];
  const low = Math.min(60, quality - 30);
  const lowShort = Math.min(75, quality - 15);
  const sure = Math.min(80, quality - 10);
  const edge = width * 0.005;

  const isJunk = (words: OcrWord[]) => {
    if (!words.some((w) => hasLetter(w.text))) return true;
    const mean = meanConfidence(words);
    if (charCount(words) <= 2) return mean < lowShort;
    // 一部の字だけ確からしさが極端に低いことはよくある（画数の多い字など）。
    // 半分以上の字がはっきり読めていれば、文章として残す。
    const sureChars = charCount(words.filter((w) => (w.confidence ?? 100) >= sure));
    return mean < low && sureChars < charCount(words) / 2;
  };
  /** まとまりの両端から、飾りを読み違えたとみられる単語を外す。 */
  const trim = (words: OcrWord[]) => {
    const junkAtEdge = (w: OcrWord, leading: boolean) => {
      const confidence = w.confidence ?? 100;
      if (!hasLetter(w.text) && confidence < 15) return true;
      // 画像の端に接している（紙面の余白がない）ものは、端にかかった模様
      if ((w.bbox.x0 <= edge || w.bbox.x1 >= width - edge) && confidence < 50) return true;
      // 行頭に来ることのない句読点・閉じ括弧
      return leading && /^[。、，．,.）)」』】]+$/.test(w.text.trim());
    };
    let start = 0;
    let end = words.length;
    while (start < end && junkAtEdge(words[start], true)) start++;
    while (end > start && junkAtEdge(words[end - 1], false)) end--;
    return words.slice(start, end);
  };

  const cleaned: OcrLine[] = [];
  for (const line of lines) {
    const words = line.words.filter((w) => w.text.trim() !== '');
    // 大きく離れたところで区切り、まとまりごとに文字かどうかを判定する。
    // 行の枠は飾りを巻き込んで大きくなっていることがあるので、文字の大きさは単語の枠からも測る。
    const lineEm = Math.min(em, median(words.map((w) => w.bbox.y1 - w.bbox.y0)) || em);
    // 字間を広くとった見出しを 1 字ずつに分けてしまわないよう、その行のふつうの字間とも比べる
    const gaps: number[] = [];
    for (let i = 1, r = words[0]?.bbox.x1 ?? 0; i < words.length; i++) {
      gaps.push(Math.max(0, words[i].bbox.x0 - r));
      r = Math.max(r, words[i].bbox.x1);
    }
    const apart = Math.max(1.5 * lineEm, gaps.length >= 3 ? 2.5 * median(gaps) : 0);
    const segments: OcrWord[][] = [];
    let reach = -Infinity;
    for (const w of words) {
      if (segments.length === 0 || w.bbox.x0 - reach > apart) segments.push([]);
      segments[segments.length - 1].push(w);
      reach = Math.max(reach, w.bbox.x1);
    }
    const kept = segments
      .map(trim)
      .filter((s) => s.length > 0 && !isJunk(s))
      .flat();
    if (kept.length === 0) continue;
    if (kept.length === words.length) {
      cleaned.push(line);
      continue;
    }
    cleaned.push(lineOf(kept));
  }
  return cleaned;
}

/** 単語の並びから行を作る。行の枠は単語の枠から測る。 */
function lineOf(words: OcrWord[]): OcrLine {
  return {
    bbox: {
      x0: Math.min(...words.map((w) => w.bbox.x0)),
      y0: median(words.map((w) => w.bbox.y0)),
      x1: Math.max(...words.map((w) => w.bbox.x1)),
      y1: median(words.map((w) => w.bbox.y1)),
    },
    words,
  };
}

/** 単語をつないで 1 つの文字列にする。和文どうしは詰め、それ以外は空白で区切る。 */
function joinWords(words: OcrWord[]): string {
  let text = '';
  for (const w of words) {
    const next = w.text.trim();
    const last = text.slice(-1);
    text += text && !(isCJK(last) || isCJK(next[0] ?? '')) ? ` ${next}` : next;
  }
  return text;
}

/**
 * 白抜きの帯だけを認識し直した結果（regionLines）を、全体の認識結果に組み入れる。
 * 帯の中は、まわりの飾りに邪魔されないぶん、単独で認識したほうがよく読める。
 * ただし切り出して認識すると単語の枠が帯いっぱいに広がりやすいので、位置は全体の認識結果から取る。
 */
export function mergeRegionLines(lines: OcrLine[], region: Region, regionLines: OcrLine[]): OcrLine[] {
  const height = region.y1 - region.y0;
  // 帯の縁取りを記号として読んだものを外す
  const margin = 0.15 * height;
  const atFrame = (w: OcrWord) => !hasLetter(w.text) && (w.bbox.x0 - region.x0 < margin || region.x1 - w.bbox.x1 < margin);
  const fresh: OcrWord[][] = [];
  for (const line of regionLines) {
    const words = line.words.filter((w) => w.text.trim() !== '');
    let start = 0;
    let end = words.length;
    while (start < end && atFrame(words[start])) start++;
    while (end > start && atFrame(words[end - 1])) end--;
    if (end > start) fresh.push(words.slice(start, end));
  }
  const inside = (w: OcrWord) => {
    const cx = (w.bbox.x0 + w.bbox.x1) / 2;
    const cy = (w.bbox.y0 + w.bbox.y1) / 2;
    return cx >= region.x0 && cx <= region.x1 && cy >= region.y0 && cy <= region.y1;
  };
  const freshWords = fresh.flat();
  const oldWords = lines.flatMap((l) => l.words).filter((w) => w.text.trim() !== '' && inside(w));
  if (freshWords.length === 0) return lines;
  // 全体の認識のほうがよく読めている場合は、そのままにする
  if (oldWords.length && meanConfidence(oldWords) >= meanConfidence(freshWords) && charCount(oldWords) >= charCount(freshWords)) {
    return lines;
  }

  const merged: OcrLine[] = [];
  for (const line of lines) {
    const rest = line.words.filter((w) => w.text.trim() !== '' && !inside(w));
    if (rest.length === line.words.length) merged.push(line);
    else if (rest.length) merged.push(lineOf(rest));
  }
  const located = oldWords.filter((w) => hasLetter(w.text));
  for (const words of fresh) {
    let bbox: Bbox;
    if (fresh.length === 1 && located.length) {
      // 全体の認識で文字が見つかっていた位置
      bbox = lineOf(located).bbox;
    } else {
      // 手がかりがなければ、帯の縁取りを除いた内側に収める
      const own = lineOf(words).bbox;
      const tall = own.y1 - own.y0 > 0.7 * height;
      bbox = {
        x0: Math.max(own.x0, region.x0 + margin),
        x1: Math.min(own.x1, region.x1 - margin),
        y0: tall ? region.y0 + 0.25 * height : own.y0,
        y1: tall ? region.y1 - 0.25 * height : own.y1,
      };
    }
    merged.push({ bbox, words: [{ text: joinWords(words), bbox, confidence: meanConfidence(words) }] });
  }
  return merged;
}

/** 認識結果（行と単語の枠）を、位置つきの文字列片に変換する。unit は座標を割る値。 */
export function runsFromOcrLines(lines: OcrLine[], unit: number): Run[] {
  const heights = lines.map((l) => l.bbox.y1 - l.bbox.y0).filter((h) => h > 0);
  const typical = median(heights);
  const runs: Run[] = [];
  for (const line of lines) {
    const height = line.bbox.y1 - line.bbox.y0;
    if (height <= 0) continue;
    // 行の高さは文字の形（上下にはみ出す字の有無）で揺れるので、標準に近ければ標準の高さにそろえる
    const size = Math.abs(height - typical) / typical <= 0.3 ? typical : height;
    const base = line.baseline;
    for (const word of line.words) {
      const text = word.text.trim();
      if (!text) continue;
      const cx = (word.bbox.x0 + word.bbox.x1) / 2;
      let y = line.bbox.y1;
      if (base && base.x1 > base.x0) {
        const t = Math.min(1, Math.max(0, (cx - base.x0) / (base.x1 - base.x0)));
        y = base.y0 + (base.y1 - base.y0) * t;
      }
      runs.push({ str: text, x: word.bbox.x0 / unit, y: y / unit, w: (word.bbox.x1 - word.bbox.x0) / unit, size: size / unit });
    }
  }
  return runs;
}

/**
 * 画像 1 枚を文字認識する。
 * unit を渡すと座標をその値で割る（PDF のページを拡大して画像にした場合に、元の単位へ戻すため）。
 */
export async function recognize(
  canvas: HTMLCanvasElement,
  unit = 1,
  onProgress?: (ratio: number, status: string) => void,
): Promise<PageInput> {
  progressListener = onProgress ?? null;
  try {
    // 濃い地に白抜きの文字は、白地に黒い文字へ直してから認識する
    let regions: Region[] = [];
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      regions = invertDarkRegions(pixels);
      if (regions.length) ctx.putImageData(pixels, 0, 0);
    }
    const linesOf = (data: { blocks: { paragraphs: { lines: OcrLine[] }[] }[] | null }): OcrLine[] =>
      (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
    const read = async (langs: string[]): Promise<OcrLine[]> => {
      const worker = await getWorker(langs);
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      return linesOf(data);
    };
    let langs = ['jpn', 'eng'];
    let lines = await read(langs);
    if (isMostlyLatin(lines)) {
      langs = ['eng'];
      lines = await read(langs);
    }

    // 白抜きだった帯は、そこだけを切り出して認識し直す（画像の大半を占める領域は全体の認識で足りる）
    const bands = regions
      .filter((r) => (r.x1 - r.x0) * (r.y1 - r.y0) < 0.5 * canvas.width * canvas.height)
      .slice(0, MAX_BANDS);
    if (bands.length) {
      const worker = await getWorker(langs);
      progressListener = null;
      for (const region of bands) {
        const rectangle = { left: region.x0, top: region.y0, width: region.x1 - region.x0, height: region.y1 - region.y0 };
        const { data } = await worker.recognize(canvas, { rectangle }, { blocks: true, text: false });
        lines = mergeRegionLines(lines, region, linesOf(data));
      }
    }
    return {
      width: canvas.width / unit,
      height: canvas.height / unit,
      runs: runsFromOcrLines(cleanOcrLines(lines, canvas.width), unit),
      ocr: true,
    };
  } finally {
    progressListener = null;
  }
}
