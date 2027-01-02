/**
 * 画像の文字認識（OCR）。すべてブラウザの中で動かすので、画像は外部に送られない。
 * 和文は NDLOCR-Lite（国立国会図書館）、欧文だけの紙面は Tesseract で読む。
 * NDLOCR-Lite を動かせないときは、和文も Tesseract で読む。
 */
import type { Worker } from 'tesseract.js';
import { firstChar, isCJK, lastChar, LONE_CLOSING, median } from '../core/chars';
import { HEADER_ZONE } from '../core/headerFooter';
import { fixOcrText } from '../core/reflow';
import { joinCellLines, markdownRow } from '../core/table';
import type { PageInput, Run } from '../core/types';
import { abortable, UnavailableError } from '../errors';
import { fitScale } from './canvas';
import type { ReadLine } from './ndl/pipeline';
import type { Table } from './tables';
import { guessVertical, invertDarkRegions } from './preprocess';
import { findTables } from './tables';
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
/** Tesseract で認識している最中の数（準備も含む） */
let running = 0;

/**
 * Tesseract の認識を打ち切る。途中で止める手段がないので、スレッドごと終わらせる。
 * 次に使うときに作り直す（認識用のデータは、ブラウザに保存してあるものを使う）。
 */
function stopWorkers() {
  for (const promise of workers.values()) void promise.then((worker) => worker.terminate()).catch(() => {});
  workers.clear();
}
let progressListener: ((ratio: number, status: string) => void) | null = null;

/** 縦書きの認識に使うモデル。縦に組まれた 1 つのまとまりとして読ませる（読み取りモード 5）。 */
export const VERTICAL_LANGS = ['jpn_vert'];

/**
 * 認識モデルは初回だけダウンロードされ、以後はブラウザに保存される。
 * Tesseract のプログラム（スレッドのスクリプトと WebAssembly）は、このサイトに置いたものを使う
 * （scripts/copy-runtime-assets.mjs が public/tesseract へ写す）。既定では外部の CDN から取得して実行するが、
 * そうすると、CDN の側で書き換えられたものがそのまま動いてしまう。
 */
function getWorker(langs: string[]): Promise<Worker> {
  const key = langs.join('+');
  let promise = workers.get(key);
  if (!promise) {
    promise = (async () => {
      const { createWorker, PSM } = await import('tesseract.js');
      const base = `${import.meta.env.BASE_URL}tesseract/`;
      // createWorker は、認識用のデータを取得できなかったとき、失敗を知らせずに、結果を返さないまま止まる。
      // 失敗は errorHandler には届くので、そこで受けて、取得できなかったものとして扱う
      const worker = await new Promise<Worker>((resolve, reject) => {
        createWorker(langs, 1, {
          workerPath: `${base}worker.min.js`,
          corePath: base,
          workerBlobURL: false,
          logger: (m) => progressListener?.(m.progress, m.status),
          errorHandler: (error) => reject(error instanceof Error ? error : new Error(String(error))),
        }).then(resolve, reject);
      });
      if (langs === VERTICAL_LANGS) await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK_VERT_TEXT });
      return worker;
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

/**
 * 小さい画像は拡大してから認識する（文字が小さいと精度が落ちるため）。
 * 大きすぎる画像は、canvas に確保できる大きさまで縮める。
 */
export async function imageToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = fitScale(bitmap.width, bitmap.height, Math.min(3, Math.max(1, 2400 / longest)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The canvas is unavailable');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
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
  const lowShort = Math.min(85, quality - 8);
  const sure = Math.min(80, quality - 10);
  const edge = width * 0.005;

  /** detached は、同じ行の本文から離れたところにある断片。 */
  const isJunk = (words: OcrWord[], detached: boolean) => {
    if (!words.some((w) => hasLetter(w.text))) return true;
    const mean = meanConfidence(words);
    if (charCount(words) <= (detached ? 4 : 2)) return mean < lowShort;
    // 一部の字だけ確からしさが極端に低いことはよくある（画数の多い字、筆文字の書体など）。
    // 飾りを読み違えたものは、はっきり読めた字がほとんどない。3 割以上がはっきり読めていれば、文章として残す。
    const sureChars = charCount(words.filter((w) => (w.confidence ?? 100) >= sure));
    return mean < low && sureChars < charCount(words) * 0.3;
  };
  /** まとまりの両端から、飾りを読み違えたとみられる単語を外す。 */
  const trim = (words: OcrWord[]) => {
    const junkAtEdge = (w: OcrWord, leading: boolean) => {
      const confidence = w.confidence ?? 100;
      if (!hasLetter(w.text) && confidence < 50) return true;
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
    const trimmed = segments.map(trim).filter((s) => s.length > 0);
    // いちばん長いまとまりを本文とし、ほかは本文から離れた断片として厳しめに見る
    const counts = trimmed.map(charCount);
    const main = counts.indexOf(Math.max(...counts));
    const kept = trimmed.filter((s, i) => !isJunk(s, i !== main)).flat();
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

/**
 * 縦書きの認識結果を、横書きと同じ形に置き換える（左へ 90 度回した座標にする）。
 * 上から下へ進む行が左から右へ進む行になり、右の行ほど上に来るので、あとの処理を横書きと共通にできる。
 * width は元の画像の幅。
 */
export function rotateVerticalLines(lines: OcrLine[], width: number): OcrLine[] {
  const turn = (b: Bbox): Bbox => ({ x0: b.y0, x1: b.y1, y0: width - b.x1, y1: width - b.x0 });
  return lines.map((line) => ({
    bbox: turn(line.bbox),
    words: line.words.map((w) => ({ ...w, bbox: turn(w.bbox) })).sort((a, b) => a.bbox.x0 - b.bbox.x0),
  }));
}

/** はっきり読めた字の数。読む向きを選ぶときの目安にする。 */
function sureChars(lines: OcrLine[]): number {
  return charCount(lines.flatMap((l) => l.words).filter((w) => (w.confidence ?? 100) >= 80 && hasLetter(w.text)));
}

/**
 * NDLOCR-Lite が読んだ行を、文章の復元に渡す形にする。
 * 縦書きの紙面は、横書きと同じ形に置き換える（rotateVerticalLines）。
 * 紙面の向きと違う向きの行（縦書きの紙面にある横書きの見出しなど）は、それぞれ独立した段落として本文の前後に置く。
 */
export function pageFromNdlLines(read: ReadLine[], width: number, height: number, unit = 1): PageInput {
  const weight = (l: ReadLine) => l.segments.reduce((n, s) => n + Array.from(s.text).length, 0);
  // 表のセルの中の行は、表としてまとめて、あとで足す
  const lines = withoutSpeakerMark(read.filter((l) => !l.cell));
  const total = lines.reduce((n, l) => n + weight(l), 0);
  const vertical = lines.filter((l) => l.vertical).reduce((n, l) => n + weight(l), 0) > total / 2;
  const toOcr = (l: ReadLine): OcrLine => ({
    bbox: l.box,
    words: l.segments.map((s) => ({ text: s.text, bbox: s.box, confidence: l.confidence * 100 })),
  });
  // 句読点や閉じ括弧だけの行（行の終わりに入らず、次の行へ送られたもの）には、向きがない。
  // 箱の形から決めた向きは当てにせず、紙面の向きに合わせる（向きの違う行として、本文のあとへ回されないように）
  const along = (l: ReadLine) => l.vertical === vertical || LONE_CLOSING.test(textOf(l));
  const body = lines.filter(along);
  const stray = lines.filter((l) => !along(l));
  const main = vertical ? rotateVerticalLines(body.map(toOcr), width) : body.map(toOcr);
  const pageWidth = vertical ? height : width;
  const pageHeight = vertical ? width : height;
  if (main.length && stray.length) {
    const em = median(main.map((l) => l.bbox.y1 - l.bbox.y0));
    const left = Math.min(...main.map((l) => l.bbox.x0));
    const top = Math.min(...main.map((l) => l.bbox.y0));
    const bottom = Math.max(...main.map((l) => l.bbox.y1));
    // 本文より先に読むもの：本文より上にある行。縦書きの紙面では、本文より右にある行も。
    const bodyTop = Math.min(...body.map((l) => l.box.y0));
    const bodyRight = Math.max(...body.map((l) => l.box.x1));
    const first = (l: ReadLine) => l.box.y1 <= bodyTop || (vertical && l.box.x0 >= bodyRight);
    const place = (l: ReadLine, y: number): OcrLine => {
      const text = l.segments.map((s) => s.text).join(' ');
      const bbox = { x0: left, x1: left + Array.from(text).length * em, y0: y, y1: y + em };
      return { bbox, words: [{ text, bbox, confidence: l.confidence * 100 }] };
    };
    const order = (a: ReadLine, b: ReadLine) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0;
    const before = stray.filter(first).sort(order);
    const after = stray.filter((l) => !first(l)).sort(order);
    // 本文とのあいだ、行どうしのあいだを 3 行ぶん空けて、別の段落として扱われるようにする
    const above = before.map((_, i) => top - (before.length - i) * 3 * em - em);
    const below = after.map((_, i) => bottom + (i + 1) * 3 * em);
    // 元の画像で上下の余白にあった行（柱やページ番号）は、置き直したあとも紙面の上下の余白に入るようにする。
    // ヘッダーやページ番号を取り除く処理（core/headerFooter.ts）は、紙面の上下の端にある行を見るため。
    // 縦書きの紙面では、回したあとの上下が元の左右にあたるので、そのままでは本文の位置しだいで余白から外れる
    const headers = before.filter((l) => l.box.y1 <= HEADER_ZONE * height).length;
    const footers = after.filter((l) => l.box.y0 >= (1 - HEADER_ZONE) * height).length;
    if (headers) {
      const up = Math.max(0, above[headers - 1] + em - 0.1 * pageHeight);
      for (let i = 0; i < headers; i++) above[i] -= up;
    }
    if (footers) {
      const down = Math.max(0, 0.9 * pageHeight - below[after.length - footers]);
      for (let i = after.length - footers; i < after.length; i++) below[i] += down;
    }
    before.forEach((l, i) => main.push(place(l, above[i])));
    after.forEach((l, i) => main.push(place(l, below[i])));
  } else if (!main.length) {
    main.push(...stray.map(toOcr));
  }
  const runs = runsFromOcrLines(main, unit);
  const cells = read.filter((l) => l.cell);
  runs.push(...tableRuns(tablesFromNdlLines(cells), main, vertical, unit));
  return { width: pageWidth / unit, height: pageHeight / unit, runs, ocr: true };
}

const textOf = (l: ReadLine) => l.segments.map((s) => s.text).join('');

/**
 * 発言の頭の印（AI の CLI が、発言の 1 行目の左に描く ●）を取り除く。
 * 貼り付けたテキストと同じ見分け方をする（core/terminal.ts）：いちばん上の行の左にだけ印があって、
 * ほかの行がどれも、印より右から始まっている。
 * 印は、それだけの行として読まれることも、1 行目の文の頭の字として読まれることもある。
 * それだけの行のときは「・」と読まれることがあるので、箇条書きの小さな「・」と区別するために、大きな丸だけを印とみなす。
 */
function withoutSpeakerMark(lines: ReadLine[]): ReadLine[] {
  if (lines.length < 3) return lines;
  // 1 字ぶんの大きさ（2 字以上ある行の太さ）
  const thickness = (l: ReadLine) => Math.min(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0);
  const em = median(lines.filter((l) => Array.from(textOf(l)).length > 1).map(thickness));
  const topOf = (among: ReadLine[]) => among.reduce((a, b) => (b.box.y0 < a.box.y0 ? b : a));

  // 印だけの行
  const alone = lines.find((l) => {
    if (!/^[・●•⏺]$/u.test(textOf(l))) return false;
    const { x0, x1, y0, y1 } = l.box;
    if (x1 - x0 < 0.45 * em || y1 - y0 < 0.45 * em) return false;
    const others = lines.filter((o) => o !== l);
    // いちばん上の行と同じ高さにあって、ほかのどの行よりも左にある
    const top = topOf(others);
    const middle = (y0 + y1) / 2;
    return middle > top.box.y0 && middle < top.box.y1 && others.every((o) => o.box.x0 > (x0 + x1) / 2);
  });
  if (alone) return lines.filter((l) => l !== alone);

  // 1 行目の文の頭の字として読まれた印
  const top = topOf(lines);
  const others = lines.filter((l) => l !== top);
  const [head, ...tail] = top.segments;
  const text = head.text.replace(/^[●⏺]\s*/u, '');
  if (top.vertical || text === head.text || text === '') return lines;
  if (others.some((o) => o.box.x0 < top.box.x0 + 0.75 * em || /^[●⏺]/u.test(textOf(o)))) return lines;
  // 文は、続きの行と同じ位置から始まる
  const x0 = Math.min(head.box.x1, Math.max(head.box.x0, Math.min(...others.map((o) => o.box.x0))));
  const stripped = { ...top, box: { ...top.box, x0 }, segments: [{ box: { ...head.box, x0 }, text }, ...tail] };
  return lines.map((l) => (l === top ? stripped : l));
}

/** 読み取った表。rows は、行ごと・セルごとの文字列 */
interface ReadTable {
  /** 表の中の字のある範囲 */
  box: Bbox;
  rows: string[][];
}

/** NDLOCR-Lite で読んだ、表のセルの中の行を、表ごとにまとめる。 */
function tablesFromNdlLines(cells: ReadLine[]): ReadTable[] {
  const groups = new Map<number, ReadLine[]>();
  for (const line of cells) groups.set(line.cell!.table, [...(groups.get(line.cell!.table) ?? []), line]);
  return [...groups.values()].map((group) => {
    const { rows, columns } = group[0].cell!;
    const grid = Array.from({ length: rows }, () => Array.from({ length: columns }, (): ReadLine[] => []));
    for (const line of group) grid[line.cell!.row][line.cell!.column].push(line);
    return {
      box: union(group.map((l) => l.box)),
      rows: grid.map((row) =>
        row.map((cell) => {
          const inOrder = cell.sort((a, b) => a.box.y0 - b.box.y0);
          return fixOcrText(joinCellLines(inOrder.map((l) => l.segments.map((s) => s.text).join(' '))));
        }),
      ),
    };
  });
}

const union = (boxes: Bbox[]): Bbox => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
});

/**
 * 読み取った表を、文字列片にする。表の 1 行が、そのまま残す 1 つの文字列片になる。
 * 表は、紙面の中でのもとの位置に置く。縦書きの紙面では、本文を横書きの形に置き換えてあるので、本文のあとに置く。
 */
function tableRuns(tables: ReadTable[], main: OcrLine[], vertical: boolean, unit: number): Run[] {
  if (tables.length === 0) return [];
  const heights = main.length
    ? main.map((l) => l.bbox.y1 - l.bbox.y0)
    : tables.map((t) => (t.box.y1 - t.box.y0) / t.rows.length);
  const em = median(heights);
  let below = main.length ? Math.max(...main.map((l) => l.bbox.y1)) + 3 * em : 0;
  const left = main.length ? Math.min(...main.map((l) => l.bbox.x0)) : 0;
  const runs: Run[] = [];
  for (const table of [...tables].sort((a, b) => a.box.y0 - b.box.y0)) {
    // 表の行は、行間を詰めて、もとの表の高さの中に収める（行のあいだに空行が入らず、下に続く文章より前に来るように）
    const pitch = vertical ? em : Math.min(em, (table.box.y1 - table.box.y0) / table.rows.length);
    const x = vertical ? left : table.box.x0;
    const y = vertical ? below : table.box.y0;
    table.rows.forEach((row, i) => {
      const str = markdownRow(row);
      runs.push({
        str,
        x: x / unit,
        y: (y + (i + 1) * pitch) / unit,
        w: (Array.from(str).length * em * 0.6) / unit,
        size: em / unit,
        pre: true,
        cells: row,
        ...(i === 0 && { head: true }),
      });
    });
    below += (table.rows.length + 3) * em;
  }
  return runs;
}

/** 読み取った行（Tesseract）の文字列。和文の字のあいだの空白は詰める。 */
const lineText = (line: OcrLine) =>
  line.words
    .map((w) => w.text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(new RegExp(`(?<=${CJK_CHAR}) (?=${CJK_CHAR})`, 'g'), '');
const CJK_CHAR = '[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]';

/** セルを切り出して読み直す回数の上限（1 ページあたり。認識のたびに時間がかかるため） */
const MAX_CELL_READS = 24;

/** 語を、上から下へ、行ごとに左から右へ並べる。boxes があれば、その行（字のある高さ）ごとに分ける。 */
function wordsInLines(words: OcrWord[], boxes: Bbox[]): OcrWord[][] {
  const middle = (w: OcrWord) => (w.bbox.y0 + w.bbox.y1) / 2;
  const groups: OcrWord[][] = boxes.map(() => []);
  if (boxes.length) {
    for (const word of words) {
      const y = middle(word);
      const distance = (box: Bbox) => (y < box.y0 ? box.y0 - y : y > box.y1 ? y - box.y1 : 0);
      let at = 0;
      boxes.forEach((box, i) => {
        if (distance(box) < distance(boxes[at])) at = i;
      });
      groups[at].push(word);
    }
  } else {
    // 行の位置が分からないときは、上下に重なる語を同じ行とみなす
    for (const word of [...words].sort((a, b) => middle(a) - middle(b))) {
      const last = groups[groups.length - 1];
      if (last && middle(word) < Math.max(...last.map((w) => w.bbox.y1))) last.push(word);
      else groups.push([word]);
    }
  }
  return groups.map((group) => group.sort((a, b) => a.bbox.x0 - b.bbox.x0));
}

/**
 * Tesseract で読んだ行から、罫線で囲まれた表の中のものを取り出して、表としてまとめる。
 * 紙面全体の認識は、となりのセルの字を 1 つの行として読むので、読めた語を位置でセルに割り振る。
 * セルの枠をまたいで読まれた語のあるセルと、字があるのに語が 1 つも割り振られなかったセルは、そのセルだけを切り出して読み直す。
 * 読めていた語を落とさないように、本文から外すのは、セルに入れた語だけにする。
 */
export async function takeTables(
  lines: OcrLine[],
  tables: Table[],
  reread: (box: Bbox) => Promise<OcrLine[]>,
): Promise<{ lines: OcrLine[]; tables: ReadTable[] }> {
  if (tables.length === 0) return { lines, tables: [] };
  const inside = (box: Bbox, outer: Bbox) => {
    const x = (box.x0 + box.x1) / 2;
    const y = (box.y0 + box.y1) / 2;
    return x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1;
  };
  const overlaps = (a: Bbox, b: Bbox) => a.y0 < b.y1 && a.y1 > b.y0 && a.x0 < b.x1 && a.x1 > b.x0;
  const words = lines.flatMap((l) => l.words).filter((w) => w.text.trim());
  /** セルに入れた語と、罫線を字として読んだもの（本文から外す） */
  const taken = new Set<OcrWord>();
  const read: ReadTable[] = [];
  let rereads = 0;
  for (const table of tables) {
    // 表の中の語を、先にセルごとに分けておく
    const within = words.filter((w) => overlaps(w.bbox, table.box));
    const own = new Map<Table['cells'][number], OcrWord[]>(table.cells.map((cell) => [cell, []]));
    for (const word of within) {
      const cell = table.cells.find((c) => inside(word.bbox, c.box));
      if (cell) own.get(cell)!.push(word);
      // どのセルにも入らない、字を含まない語は、罫線を読んだもの
      else if (inside(word.bbox, table.box) && !hasLetter(word.text)) taken.add(word);
    }
    const rows = Array.from({ length: table.rows }, () => Array<string>(table.columns).fill(''));
    const extent: Bbox[] = [];
    for (const cell of table.cells) {
      const mine = own.get(cell)!;
      // 字のある高さが見つからなかったセルでも、字を含む語が読めていれば、それを使う
      const lettered = mine.filter((w) => hasLetter(w.text));
      if (cell.lines.length === 0 && lettered.length === 0) {
        mine.forEach((w) => taken.add(w));
        continue;
      }
      // 枠をまたいでいる語（となりのセルの字とつながって読まれたもの）
      const slack = cell.lines.length ? 0.25 * (cell.lines[0].y1 - cell.lines[0].y0) : 0;
      const crossing = within.filter(
        (w) => overlaps(w.bbox, cell.box) && (w.bbox.x0 < cell.box.x0 - slack || w.bbox.x1 > cell.box.x1 + slack),
      );
      let texts: string[] = [];
      if ((mine.length === 0 || crossing.length > 0) && cell.lines.length > 0 && rereads < MAX_CELL_READS) {
        rereads++;
        texts = (await reread(cell.box)).map(lineText).filter(Boolean);
        // 読み直せたら、またいでいた語は、このセルのぶんを読み終えたものとして扱う
        if (texts.length) [...mine, ...crossing].forEach((w) => taken.add(w));
      }
      if (texts.length === 0) {
        // 読み直さなかった、または読み直しても何も読めなかったときは、はじめに読めていた語を使う
        texts = wordsInLines(mine, cell.lines).map((ws) => lineText({ bbox: cell.box, words: ws }));
        mine.forEach((w) => taken.add(w));
      }
      rows[cell.row][cell.column] = joinCellLines(texts);
      extent.push(...cell.lines, ...mine.map((w) => w.bbox));
    }
    if (extent.length) read.push({ box: union(extent), rows });
  }
  // セルに入れた語は、本文から外す（語の単位で外す。行が表の外まで続いていることがあるため）
  const outside = lines
    .map((line) => {
      const left = line.words.filter((w) => !taken.has(w));
      return left.length === line.words.length ? line : { ...line, words: left, bbox: union(left.map((w) => w.bbox)) };
    })
    .filter((line) => line.words.some((w) => w.text.trim()));
  return { lines: outside, tables: read };
}

/** 単語をつないで 1 つの文字列にする。和文どうしは詰め、それ以外は空白で区切る。 */
function joinWords(words: OcrWord[]): string {
  let text = '';
  for (const w of words) {
    const next = w.text.trim();
    // 字は符号位置で数える（𠮷 のような字は、2 つの符号で 1 字）
    text += text && !(isCJK(lastChar(text)) || isCJK(firstChar(next))) ? ` ${next}` : next;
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

/** 画像（rectangle があればその範囲）を、指定した言語のモデルで認識して行を返すもの。 */
export type OcrReader = (langs: string[], rectangle?: { left: number; top: number; width: number; height: number }) => Promise<OcrLine[]>;

/** 読み取った結果。座標は読む向きにそろえてある（縦書きは左へ 90 度回した座標）。 */
interface Reading {
  lines: OcrLine[];
  /** 罫線で囲まれた表（lines には含めない） */
  tables: ReadTable[];
  width: number;
  height: number;
  /** はっきり読めた字の数 */
  sure: number;
  /** 飾りを除く前の字数 */
  total: number;
}

/**
 * 前処理を済ませた画像を認識し、位置つきの文字列片にする。
 * regions は白抜きから直した領域、direction は紙面のようすから見た読む向き。
 * unit を渡すと座標をその値で割る（PDF のページを拡大して画像にした場合に、元の単位へ戻すため）。
 */
export async function readPage(
  read: OcrReader,
  size: { width: number; height: number },
  regions: Region[],
  direction: { vertical: boolean; possible: boolean },
  unit = 1,
  /** 欧文だけの紙面だと分かっているとき。はじめから英語だけで読む。 */
  latin = false,
  /** 画像から、罫線で囲まれた表を探すもの（em は、読み取った行の高さ） */
  findTablesIn?: (em: number) => Table[],
): Promise<PageInput> {
  const reading = (
    raw: OcrLine[],
    lines: OcrLine[],
    width: number,
    height: number,
    tables: ReadTable[] = [],
  ): Reading => ({
    lines,
    tables,
    width,
    height,
    sure: sureChars(lines) + tables.reduce((n, t) => n + t.rows.flat().join('').length, 0),
    total: charCount(raw.flatMap((l) => l.words)),
  });

  const horizontal = async (): Promise<Reading> => {
    let langs = latin ? ['eng'] : ['jpn', 'eng'];
    let lines = await read(langs);
    if (!latin && isMostlyLatin(lines)) {
      langs = ['eng'];
      lines = await read(langs);
    }
    const raw = lines;
    // 白抜きだった帯は、そこだけを切り出して認識し直す（画像の大半を占める領域は全体の認識で足りる）
    const bands = regions.filter((r) => (r.x1 - r.x0) * (r.y1 - r.y0) < 0.5 * size.width * size.height).slice(0, MAX_BANDS);
    for (const region of bands) {
      const rectangle = { left: region.x0, top: region.y0, width: region.x1 - region.x0, height: region.y1 - region.y0 };
      lines = mergeRegionLines(lines, region, await read(langs, rectangle));
    }
    const cleaned = cleanOcrLines(lines, size.width);
    if (!findTablesIn || cleaned.length === 0) return reading(raw, cleaned, size.width, size.height);
    // 罫線で囲まれた表は、セルごとにまとめる
    const found = findTablesIn(median(cleaned.map((l) => l.bbox.y1 - l.bbox.y0)));
    const reread = (box: Bbox) =>
      read(langs, { left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 });
    const taken = await takeTables(cleaned, found, reread);
    return reading(raw, taken.lines, size.width, size.height, taken.tables);
  };
  const vertical = async (): Promise<Reading> => {
    const raw = await read(VERTICAL_LANGS);
    const turned = rotateVerticalLines(raw, size.width);
    return reading(raw, cleanOcrLines(turned, size.height), size.height, size.width);
  };

  // 紙面のようすから読む向きを決める。ほとんど読めなかったときは、もう一方の向きでも読んで、よく読めたほうを採る。
  let best = direction.vertical && !latin ? await vertical() : await horizontal();
  const poor = best.sure < 0.5 * best.total || best.sure < 4;
  if (!latin && poor && (direction.vertical || direction.possible)) {
    const other = direction.vertical ? await horizontal() : await vertical();
    if (other.sure > best.sure) best = other;
  }
  const runs = runsFromOcrLines(best.lines, unit);
  runs.push(...tableRuns(best.tables, best.lines, false, unit));
  return { width: best.width / unit, height: best.height / unit, runs, ocr: true };
}

/**
 * 欧文だけの紙面かどうかを、紙面の中ほどを英語として読んで確かめる。
 * 和文を英語として読むと、でたらめな字が低い確からしさで並ぶ。はっきり読めた英単語が大半なら欧文。
 */
export function looksLatin(lines: OcrLine[]): boolean {
  const words = lines.flatMap((l) => l.words);
  const letters = (w: OcrWord) => (w.text.match(/[A-Za-z]/g) ?? []).length;
  const sure = words.filter((w) => (w.confidence ?? 0) >= 80 && /^[A-Za-z][A-Za-z'’.,;:!?()"-]+$/.test(w.text));
  const count = sure.reduce((n, w) => n + letters(w), 0);
  return count >= 30 && count >= 0.6 * charCount(words);
}

/** 進みぐあいの知らせ方。status が 'recognizing text' のとき ratio は認識の進み、それ以外は準備（データの読み込み）の進み。 */
type Progress = (ratio: number, status: string) => void;

/**
 * 画像 1 枚を文字認識する。
 * unit を渡すと座標をその値で割る（PDF のページを拡大して画像にした場合に、元の単位へ戻すため）。
 * signal で中断を知らせると、認識を打ち切って、そこでやめる。
 */
export async function recognize(
  canvas: HTMLCanvasElement,
  unit = 1,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<PageInput> {
  signal?.throwIfAborted();
  // Tesseract で認識している最中に中断されたら、認識そのものを打ち切る
  // （そのままにすると、次のファイルがその終わりを待つことになる）
  const stop = () => {
    if (running) stopWorkers();
  };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const recognizeWith = async (langs: string[], rectangle?: Parameters<OcrReader>[1]) => {
      running++;
      try {
        let worker: Worker;
        try {
          worker = await abortable(getWorker(langs), signal);
        } catch (error) {
          if (signal?.aborted) throw error;
          // 認識用のデータを取得できなかった、またはこの環境では動かせない
          console.error(error);
          throw new UnavailableError();
        }
        const reading = worker.recognize(canvas, rectangle ? { rectangle } : {}, { blocks: true, text: false });
        const { data } = await abortable(reading, signal);
        return (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
      } finally {
        running--;
      }
    };

    // まず、欧文だけの紙面かどうかを確かめる（紙面の中ほど 3 割だけを読むので、すぐ終わる）
    let latin = false;
    onProgress?.(0, 'preparing');
    try {
      const band = { left: 0, top: Math.round(canvas.height * 0.35), width: canvas.width, height: Math.round(canvas.height * 0.3) };
      latin = looksLatin(await recognizeWith(['eng'], band));
    } catch {
      // 確かめられなくても、先へ進める
    }
    signal?.throwIfAborted();

    // 和文（と、欧文かどうか分からなかった紙面）は NDLOCR-Lite で読む
    let ndlFailed = false;
    if (!latin) {
      try {
        const { readWithNdl } = await import('./ndl');
        const lines = await readWithNdl(
          canvas,
          (phase, ratio) => onProgress?.(ratio, phase === 'recognize' ? 'recognizing text' : 'loading model'),
          signal,
        );
        if (lines) return pageFromNdlLines(lines, canvas.width, canvas.height, unit);
        // 読んでみたら欧文だけだった
        latin = true;
      } catch (error) {
        if (signal?.aborted) throw error;
        // 動かせない環境や、モデルを取得できなかったときは、従来の認識で読む
        console.warn('NDLOCR-Lite is unavailable; falling back to Tesseract.', error);
        ndlFailed = true;
      }
    }

    // 欧文だけの紙面（と、NDLOCR-Lite を使えなかったとき）は Tesseract で読む
    progressListener = onProgress ?? null;
    // 濃い地に白抜きの文字は、白地に黒い文字へ直してから認識する
    let regions: Region[] = [];
    let direction = { vertical: false, possible: false };
    let findTablesIn: ((em: number) => Table[]) | undefined;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      regions = invertDarkRegions(pixels);
      if (regions.length) ctx.putImageData(pixels, 0, 0);
      if (ndlFailed) direction = guessVertical(pixels);
      findTablesIn = (em) => findTables(pixels.data, canvas.width, canvas.height, em);
    }
    const read: OcrReader = async (langs, rectangle) => {
      // 一部分だけの認識し直しでは、進みぐあいを巻き戻さない
      const listener = progressListener;
      if (rectangle) progressListener = null;
      try {
        return await recognizeWith(langs, rectangle);
      } finally {
        progressListener = listener;
      }
    };
    return await readPage(read, canvas, regions, direction, unit, latin, findTablesIn);
  } finally {
    signal?.removeEventListener('abort', stop);
    progressListener = null;
  }
}
