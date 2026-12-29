/**
 * NDLOCR-Lite（国立国会図書館）のモデルで、紙面の行を見つけて文字を読む。
 * 行の検出（DEIMv2）と、行ごとの文字認識（PARSeq）の 2 段階になっている。
 * ここには計算の手順だけを置き、推論の実行と画像の描画は外から受け取る（ブラウザでもテストでも同じ手順を使うため）。
 */
import { isCJK } from '../../core/chars';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 文字認識モデルの種類。読める字数の上限（30・50・100 字）で分かれている。 */
export type Tier = 30 | 50 | 100;

/** 行の検出モデルに渡す画像の一辺 */
export const DET_SIZE = 800;
/** 文字認識モデルに渡す画像の大きさ */
export const REC_HEIGHT = 24;
export const REC_WIDTH: Record<Tier, number> = { 30: 256, 50: 384, 100: 768 };

export interface Detections {
  /** 種類の番号（1 始まり） */
  labels: ArrayLike<number | bigint>;
  /** 検出モデルに渡した画像の上での位置（x0, y0, x1, y1 の並び） */
  boxes: ArrayLike<number>;
  scores: ArrayLike<number>;
  /** 字数の目安（3: 30 字まで、2: 50 字まで、それ以外: 100 字まで） */
  counts: ArrayLike<number | bigint> | null;
}

/** 推論を実行するもの */
export interface Engine {
  /** 文字認識モデルが出力する文字の一覧（出力の番号 n が charset[n - 1]、0 は終わりの印） */
  charset: string[];
  /** 1×3×800×800 の画像から、行や図の位置を見つける */
  detect(input: Float32Array): Promise<Detections>;
  /** 1×3×24×幅 の行の画像を読み、位置ごとの文字の確からしさを返す */
  read(tier: Tier, input: Float32Array): Promise<{ logits: ArrayLike<number>; steps: number; vocab: number }>;
}

/** canvas のうち、ここで使う部分 */
interface Context {
  fillStyle: unknown;
  fillRect(x: number, y: number, w: number, h: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  drawImage(image: never, ...rest: number[]): void;
  getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
}
export interface Surface {
  width: number;
  height: number;
  getContext(type: '2d', options?: { willReadFrequently?: boolean }): unknown;
}
export type CreateSurface = (width: number, height: number) => Surface;

const context = (surface: Surface) => surface.getContext('2d', { willReadFrequently: true }) as Context;

/** 見つかった行 */
export interface DetectedLine {
  box: Box;
  /** 見つけた確からしさ（0〜1） */
  score: number;
  /** 字数の目安から選んだ、最初に試す認識モデル */
  tier: Tier;
  /** 見出しとして見つかった行 */
  title: boolean;
}

/** 読み取った行 */
export interface ReadLine {
  box: Box;
  vertical: boolean;
  score: number;
  /** 読み取りの確からしさ（0〜1） */
  confidence: number;
  /**
   * 行の中身。ふつうは 1 つ。
   * 欧文が大きく離れて並んでいる行は、離れたところで分ける（和文の中の空きは全角の空白として text に入れる）。
   */
  segments: { box: Box; text: string }[];
}

/** 検出結果のうち、文章の行にあたる種類（line_main, line_caption, line_ad, line_note, line_note_tochu, line_title） */
const LINE_CLASSES = new Set([1, 2, 3, 4, 5, 16]);
const TITLE_CLASS = 16;
/** これより確からしさの低い検出は捨てる（NDLOCR-Lite の既定値） */
const DET_THRESHOLD = 0.25;

const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const intersection = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** 縦に長い行かどうか。文字認識に渡すとき、縦の行は横に倒す（NDLOCR-Lite と同じ基準）。 */
export const isVertical = (b: Box) => b.y1 - b.y0 > (b.x1 - b.x0) * 0.8;

/**
 * 検出モデルの出力から、文章の行を取り出す。
 * scale は、検出モデルに渡した画像から元の画像への倍率。
 */
export function linesFromDetections(out: Detections, scale: number, width: number, height: number): DetectedLine[] {
  const found: DetectedLine[] = [];
  for (let i = 0; i < out.scores.length; i++) {
    const score = Number(out.scores[i]);
    if (!(score > DET_THRESHOLD)) continue;
    const cls = Number(out.labels[i]) - 1;
    if (!LINE_CLASSES.has(cls)) continue;
    const box = {
      x0: Math.max(0, Math.round(Number(out.boxes[i * 4]) * scale)),
      y0: Math.max(0, Math.round(Number(out.boxes[i * 4 + 1]) * scale)),
      x1: Math.min(width, Math.round(Number(out.boxes[i * 4 + 2]) * scale)),
      y1: Math.min(height, Math.round(Number(out.boxes[i * 4 + 3]) * scale)),
    };
    if (box.x1 - box.x0 < 2 || box.y1 - box.y0 < 2) continue;
    const count = out.counts ? Number(out.counts[i]) : 0;
    found.push({ box, score, tier: count === 3 ? 30 : count === 2 ? 50 : 100, title: cls === TITLE_CLASS });
  }
  // 同じ行が（本文と見出しなど）二重に見つかることがある。大きく重なるものは 1 つにする。
  found.sort((a, b) => area(b.box) - area(a.box));
  const kept: DetectedLine[] = [];
  for (const line of found) {
    const size = area(line.box);
    const i = kept.findIndex((k) => intersection(k.box, line.box) / size >= 0.8);
    if (i < 0) {
      kept.push(line);
      continue;
    }
    // ほぼ同じ範囲なら確からしいほうを、片方がもう片方に含まれるなら大きいほうを残す
    const same = size / area(kept[i].box) >= 0.7;
    if (same && line.score > kept[i].score) kept[i] = { ...line, title: line.title || kept[i].title };
  }
  return kept;
}

/** 紙面を検出モデルの入力（正方形。余りは黒）にする。返す scale は、入力の画像から元の画像への倍率。 */
export function detectionInput(image: unknown, width: number, height: number, createSurface: CreateSurface) {
  const side = Math.max(width, height);
  const surface = createSurface(DET_SIZE, DET_SIZE);
  const ctx = context(surface);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, DET_SIZE, DET_SIZE);
  ctx.drawImage(image as never, 0, 0, (width * DET_SIZE) / side, (height * DET_SIZE) / side);
  const { data } = ctx.getImageData(0, 0, DET_SIZE, DET_SIZE);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const n = DET_SIZE * DET_SIZE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) input[c * n + i] = (data[i * 4 + c] / 255 - mean[c]) / std[c];
  }
  return { input, scale: side / DET_SIZE };
}

/** 行を切り出して、文字認識モデルの入力にする。縦の行は左へ 90 度回して横に倒す。 */
function lineInput(image: unknown, box: Box, surface: Surface): Float32Array {
  const { width: w, height: h } = surface;
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const ctx = context(surface);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  if (isVertical(box)) {
    ctx.setTransform(0, -1, 1, 0, 0, h);
    ctx.drawImage(image as never, box.x0, box.y0, bw, bh, 0, 0, h, w);
  } else {
    ctx.drawImage(image as never, box.x0, box.y0, bw, bh, 0, 0, w, h);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const { data } = ctx.getImageData(0, 0, w, h);
  const n = w * h;
  const input = new Float32Array(3 * n);
  // 色の並びは青・緑・赤、値は -1〜1（NDLOCR-Lite と同じ）
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) input[c * n + i] = data[i * 4 + 2 - c] / 127.5 - 1;
  }
  return input;
}

/** 認識モデルの出力を文字列にする。確からしさは、各文字の確からしさの平均。 */
export function decode(logits: ArrayLike<number>, steps: number, vocab: number, charset: string[]) {
  let text = '';
  let sum = 0;
  let n = 0;
  for (let s = 0; s < steps; s++) {
    const at = s * vocab;
    let best = 0;
    for (let v = 1; v < vocab; v++) if (logits[at + v] > logits[at + best]) best = v;
    if (best === 0) break;
    let total = 0;
    for (let v = 0; v < vocab; v++) total += Math.exp(logits[at + v] - logits[at + best]);
    text += charset[best - 1] ?? '';
    sum += 1 / total;
    n++;
  }
  // 句読点の前後に入った半角の空白は取り除く（NDLOCR-Lite と同じ）
  text = text.replace(/ ?([、。]) ?/g, '$1');
  return { text, confidence: n ? sum / n : 0 };
}

interface Reader {
  read(box: Box, tier: Tier): Promise<{ text: string; confidence: number }>;
}

function createReader(image: unknown, engine: Engine, createSurface: CreateSurface): Reader {
  const surfaces = new Map<Tier, Surface>();
  const once = async (box: Box, tier: Tier) => {
    let surface = surfaces.get(tier);
    if (!surface) surfaces.set(tier, (surface = createSurface(REC_WIDTH[tier], REC_HEIGHT)));
    const out = await engine.read(tier, lineInput(image, box, surface));
    return decode(out.logits, out.steps, out.vocab, engine.charset);
  };
  const length = (text: string) => Array.from(text).length;
  return {
    /** 短い行は小さいモデルで読み、字数が上限に近ければ、より長い行のためのモデルで読み直す。 */
    async read(box, tier) {
      let result = await once(box, tier);
      if (tier === 30 && length(result.text) >= 25) result = await once(box, (tier = 50));
      if (tier === 50 && length(result.text) >= 45) result = await once(box, (tier = 100));
      if (tier === 100 && length(result.text) >= 98 && !isVertical(box)) {
        // 100 字に収まらない行は、半分に分けて読む
        const mid = Math.round((box.x0 + box.x1) / 2);
        const left = await once({ ...box, x1: mid }, 100);
        const right = await once({ ...box, x0: mid }, 100);
        result = { text: left.text + right.text, confidence: Math.min(left.confidence, right.confidence) };
      }
      return result;
    },
  };
}

/**
 * 行の中の大きな空き（1 字ぶんほどの、何も書かれていないところ）を探す。
 * 返すのは、行の進む向きに沿った [始まり, 終わり) の並び（行の箱の端からの距離）。
 */
export function findGaps(data: ArrayLike<number>, width: number, height: number, vertical: boolean): [number, number][] {
  const length = vertical ? height : width;
  const thickness = vertical ? width : height;
  const lum = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) {
    lum[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
    histogram[lum[i]]++;
  }
  // 地の明るさ（まんなかの値）と、そこからいちばん離れた文字の明るさ
  const at = (share: number) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += histogram[v];
      if (acc >= lum.length * share) return v;
    }
    return 255;
  };
  const ground = at(0.5);
  const contrast = Math.max(ground - at(0.02), at(0.98) - ground);
  if (contrast < 40) return [];
  const threshold = contrast * 0.5;
  const filled = new Uint8Array(length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (Math.abs(lum[y * width + x] - ground) > threshold) filled[vertical ? y : x] = 1;
    }
  }
  let first = 0;
  let last = length - 1;
  while (first <= last && !filled[first]) first++;
  while (last >= first && !filled[last]) last--;
  const gaps: [number, number][] = [];
  for (let i = first; i <= last; i++) {
    if (filled[i]) continue;
    let j = i;
    while (j <= last && !filled[j]) j++;
    if (j - i >= 0.9 * thickness) gaps.push([i, j]);
    i = j;
  }
  return gaps;
}

const squash = (text: string) => text.replace(/\s+/g, '');
/** 縦書きで、上下に大きな余白をもつ字。隣との空きが広くても、空白があるとは限らない。 */
const FLAT = new Set(['一', '二', '三', 'ニ', 'ミ', 'へ', 'ヘ', 'つ', 'っ', 'ツ', 'ッ']);
const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);

/**
 * 行の中に大きな空きがあれば、空きで区切ったそれぞれを読み直して、空きを文章に反映する。
 * 区切って読んだ結果が、行をまとめて読んだ結果と食い違うときは、空きを反映しない（読み違いを増やさないため）。
 */
async function withGaps(
  image: unknown,
  line: DetectedLine,
  whole: { text: string; confidence: number },
  reader: Reader,
  createSurface: CreateSurface,
): Promise<ReadLine['segments']> {
  const { box } = line;
  const single = [{ box, text: whole.text }];
  const vertical = isVertical(box);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const thickness = vertical ? w : h;
  if (Array.from(whole.text).length < 2 || (vertical ? h : w) < 3 * thickness) return single;
  const surface = createSurface(w, h);
  const ctx = context(surface);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image as never, box.x0, box.y0, w, h, 0, 0, w, h);
  const gaps = findGaps(ctx.getImageData(0, 0, w, h).data, w, h, vertical);
  if (gaps.length === 0 || gaps.length > 8) return single;

  // 空きで区切ったそれぞれを読む
  const edges = [0, ...gaps.flat(), vertical ? h : w];
  const parts: { box: Box; text: string }[] = [];
  for (let i = 0; i < edges.length; i += 2) {
    const part = vertical
      ? { ...box, y0: box.y0 + edges[i], y1: box.y0 + edges[i + 1] }
      : { ...box, x0: box.x0 + edges[i], x1: box.x0 + edges[i + 1] };
    const { text } = await reader.read(part, 30);
    parts.push({ box: part, text: text.trim() });
  }
  if (parts.some((p) => !p.text) || squash(parts.map((p) => p.text).join('')) !== squash(whole.text)) return single;

  const segments: ReadLine['segments'] = [];
  parts.forEach((part, i) => {
    const previous = segments[segments.length - 1];
    const before = previous ? Array.from(previous.text).pop() : undefined;
    const after = Array.from(part.text)[0];
    if (!previous) {
      segments.push({ ...part });
    } else if (!isWordChar(before) || !isWordChar(after) || (vertical && (FLAT.has(before!) || FLAT.has(after!)))) {
      // 句読点や括弧は、字の枠の片側にしか形がない。その隣の空きは、空白ではなく字の一部。
      previous.text += part.text;
      previous.box = { ...previous.box, x1: part.box.x1, y1: part.box.y1 };
    } else if (isCJK(before) && isCJK(after)) {
      // 和文どうしの空きは、全角の空白として残す
      const [from, to] = gaps[i - 1];
      previous.text += '　'.repeat(Math.max(1, Math.round((to - from) / thickness - 0.2))) + part.text;
      previous.box = { ...previous.box, x1: part.box.x1, y1: part.box.y1 };
    } else {
      // 欧文が離れて並んでいるところは、別々のまとまりにする（空白にするか桁の区切りにするかは、あとで幅から決める）
      segments.push({ ...part });
    }
  });
  return segments;
}

export interface ReadOptions {
  createSurface: CreateSurface;
  /** 進みぐあい（読み終えた行の数と、行の総数） */
  onProgress?: (done: number, total: number) => void;
  /**
   * 最初の数行を読んだところで呼ばれる。false を返すと、そこで読むのをやめる。
   * 欧文だけの紙面を、欧文に向いた別の認識に回すために使う。
   */
  proceed?: (sample: string[]) => boolean;
}

/** 様子を見るために最初に読む行の数 */
const SAMPLE = 6;

/**
 * 紙面の画像から行を見つけて読む。
 * proceed が false を返したときは null を返す。
 */
export async function readLines(
  image: unknown,
  width: number,
  height: number,
  engine: Engine,
  options: ReadOptions,
): Promise<ReadLine[] | null> {
  const { input, scale } = detectionInput(image, width, height, options.createSurface);
  const detected = linesFromDetections(await engine.detect(input), scale, width, height);
  const reader = createReader(image, engine, options.createSurface);
  const lines: ReadLine[] = [];
  // 長い行から読む（最初の数行で紙面のようすを確かめるので、手がかりの多い行を先にする）
  const order = [...detected].sort((a, b) => longer(b.box) - longer(a.box));
  for (let i = 0; i < order.length; i++) {
    const line = order[i];
    options.onProgress?.(i, order.length);
    const whole = await reader.read(line.box, line.tier);
    const text = whole.text.trim();
    // 飾りや図を行として拾ったものは、読み取りの確からしさが低い
    const junk = !text || whole.confidence < 0.5 || (line.score < 0.5 && whole.confidence < 0.9);
    if (!junk) {
      lines.push({
        box: line.box,
        vertical: isVertical(line.box),
        score: line.score,
        confidence: whole.confidence,
        segments: await withGaps(image, line, { ...whole, text }, reader, options.createSurface),
      });
    }
    if (i + 1 === Math.min(SAMPLE, order.length) && options.proceed) {
      if (!options.proceed(lines.map((l) => l.segments.map((s) => s.text).join(' ')))) return null;
    }
  }
  options.onProgress?.(order.length, order.length);
  return lines;
}

const longer = (b: Box) => Math.max(b.x1 - b.x0, b.y1 - b.y0);

/** 読み取った文字列が、ほぼ欧文だけかどうか。 */
export function mostlyLatin(texts: string[]): boolean {
  let latin = 0;
  let other = 0;
  for (const ch of texts.join('')) {
    if (/[A-Za-z]/.test(ch)) latin++;
    else if (isCJK(ch)) other++;
  }
  return latin >= 20 && latin > 8 * other;
}
