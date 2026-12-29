/** 画像の文字認識（OCR）。Tesseract をブラウザの中で動かすので、画像は外部に送られない。 */
import type { Worker } from 'tesseract.js';
import { isCJK, median } from '../core/chars';
import type { PageInput, Run } from '../core/types';

interface Bbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface OcrLine {
  bbox: Bbox;
  baseline?: Bbox;
  words: { text: string; bbox: Bbox }[];
}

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
    const read = async (langs: string[]): Promise<OcrLine[]> => {
      const worker = await getWorker(langs);
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      return (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
    };
    let lines = await read(['jpn', 'eng']);
    if (isMostlyLatin(lines)) lines = await read(['eng']);
    return {
      width: canvas.width / unit,
      height: canvas.height / unit,
      runs: runsFromOcrLines(lines, unit),
      ocr: true,
    };
  } finally {
    progressListener = null;
  }
}
