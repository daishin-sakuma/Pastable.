/**
 * NDLOCR-Lite（国立国会図書館）のモデルで、紙面の行を見つけて文字を読む。
 * 行の検出（DEIMv2）と、行ごとの文字認識（PARSeq）の 2 段階になっている。
 * ここには計算の手順だけを置き、推論の実行と画像の描画は外から受け取る（ブラウザでもテストでも同じ手順を使うため）。
 */
import { isCJK, median } from '../../core/chars';
import { findTables } from '../tables';
import type { Table } from '../tables';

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
  /**
   * 行を見つけるためのモデルを、読み込んでおく。初めてのときは、取得に時間がかかる。
   * これを待ってから中断を確かめることで、待っているあいだに取りやめになった画像の推論を始めずに済む。
   */
  prepare?(): Promise<void>;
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

/** 表の中での位置 */
export interface CellPosition {
  /** その画像の中の、何番目の表か */
  table: number;
  row: number;
  column: number;
  /** 表の行と列の数 */
  rows: number;
  columns: number;
}

/** 見つかった行 */
export interface DetectedLine {
  box: Box;
  /** 表のセルの中の行 */
  cell?: CellPosition;
  /** 表の中の、1〜3 字ほどの短い行 */
  short?: boolean;
  /** 表の中の、まるい 1 字（文字認識は「○」を数字の 0 と読むので、読んだあとで直す） */
  round?: boolean;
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
  /** 表のセルの中の行 */
  cell?: CellPosition;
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

/** 読み取った 1 字と、その確からしさ（0〜1） */
export interface Char {
  ch: string;
  p: number;
}

interface Reading {
  /** 読むのに使ったモデル */
  tier: Tier;
  text: string;
  /** 各文字の確からしさの平均 */
  confidence: number;
  chars: Char[];
}

/** 認識モデルの出力を文字列にする。確からしさは、各文字の確からしさの平均。 */
export function decode(
  logits: ArrayLike<number>,
  steps: number,
  vocab: number,
  charset: string[],
): Omit<Reading, 'tier'> {
  const read: Char[] = [];
  let sum = 0;
  for (let s = 0; s < steps; s++) {
    const at = s * vocab;
    let best = 0;
    for (let v = 1; v < vocab; v++) if (logits[at + v] > logits[at + best]) best = v;
    if (best === 0) break;
    let total = 0;
    for (let v = 0; v < vocab; v++) total += Math.exp(logits[at + v] - logits[at + best]);
    for (const ch of charset[best - 1] ?? '') read.push({ ch, p: 1 / total });
    sum += 1 / total;
  }
  const n = read.length;
  // 句読点の前後に入った半角の空白は取り除く（NDLOCR-Lite と同じ）
  const stop = (c: Char | undefined) => c?.ch === '、' || c?.ch === '。';
  const chars = read.filter((c, i) => !(c.ch === ' ' && (stop(read[i - 1]) || stop(read[i + 1]))));
  return { text: chars.map((c) => c.ch).join(''), confidence: n ? sum / n : 0, chars };
}

interface Reader {
  read(box: Box, tier: Tier): Promise<Reading>;
}

function createReader(image: unknown, engine: Engine, createSurface: CreateSurface): Reader {
  const surfaces = new Map<Tier, Surface>();
  const once = async (box: Box, tier: Tier) => {
    let surface = surfaces.get(tier);
    if (!surface) surfaces.set(tier, (surface = createSurface(REC_WIDTH[tier], REC_HEIGHT)));
    const out = await engine.read(tier, lineInput(image, box, surface));
    return { tier, ...decode(out.logits, out.steps, out.vocab, engine.charset) };
  };
  return {
    /** 短い行は小さいモデルで読み、字数が上限に近ければ、より長い行のためのモデルで読み直す。 */
    async read(box, tier) {
      let result = await once(box, tier);
      if (tier === 30 && result.chars.length >= 25) result = await once(box, (tier = 50));
      if (tier === 50 && result.chars.length >= 45) result = await once(box, (tier = 100));
      if (tier === 100 && result.chars.length >= 98) {
        // 100 字に収まらない行は、半分に分けて読む（縦の行は上下に、横の行は左右に分ける）
        const vertical = isVertical(box);
        const mid = Math.round(vertical ? (box.y0 + box.y1) / 2 : (box.x0 + box.x1) / 2);
        const head = await once(vertical ? { ...box, y1: mid } : { ...box, x1: mid }, 100);
        const tail = await once(vertical ? { ...box, y0: mid } : { ...box, x0: mid }, 100);
        result = {
          tier,
          text: head.text + tail.text,
          confidence: Math.min(head.confidence, tail.confidence),
          chars: [...head.chars, ...tail.chars],
        };
      }
      return result;
    },
  };
}

/** 行の画像を、行の進む向きに沿って見たときの、字のある・なし */
export interface Profile {
  /** 位置ごとの、字があるかどうか */
  filled: Uint8Array;
  /** 字のある範囲（最初と最後の位置） */
  first: number;
  last: number;
  /** 行の太さ（横書きなら高さ、縦書きなら幅）。ほぼ 1 字ぶんの大きさ。 */
  thickness: number;
  /** 字のある範囲の中の、何も書かれていない区間 [始まり, 終わり) */
  blanks: [number, number][];
  /** ふつうの字間（何も書かれていない区間の長さの中央値） */
  typical: number;
  /** 地の明るさと、文字との明るさの差 */
  ground: number;
  contrast: number;
}

const luminance = (data: ArrayLike<number>, i: number) =>
  Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);

/** 行の画像から、字のある位置と、字のあいだの空きを調べる。地と文字の区別がつかない画像では null。 */
export function inkProfile(data: ArrayLike<number>, width: number, height: number, vertical: boolean): Profile | null {
  const length = vertical ? height : width;
  const thickness = vertical ? width : height;
  const lum = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) {
    lum[i] = luminance(data, i);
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
  if (contrast < 40) return null;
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
  if (first > last) return null;
  const blanks: [number, number][] = [];
  for (let i = first; i <= last; i++) {
    if (filled[i]) continue;
    let j = i;
    while (j <= last && !filled[j]) j++;
    blanks.push([i, j]);
    i = j;
  }
  const lengths = blanks.map(([from, to]) => to - from).sort((a, b) => a - b);
  return { filled, first, last, thickness, blanks, typical: lengths[lengths.length >> 1] ?? 0, ground, contrast };
}

/**
 * 行の中の大きな空き（1 字ぶんほどの、何も書かれていないところ）を探す。
 * 返すのは、行の進む向きに沿った [始まり, 終わり) の並び（行の箱の端からの距離）。
 */
export function findGaps(
  data: ArrayLike<number>,
  width: number,
  height: number,
  vertical: boolean,
): [number, number][] {
  const profile = inkProfile(data, width, height, vertical);
  return profile ? profile.blanks.filter(([from, to]) => to - from >= WIDE * profile.thickness) : [];
}

/** これ以上の空きは、まわりの字に関係なく、空白とみなす（行の太さに対する比） */
const WIDE = 0.9;
/** これ以上の空きは、前後の字しだいで空白とみなす */
const NARROW = 0.55;
/** 分けて読み直すときの、1 度に読む字数の目安 */
const PIECE = 18;
/** これより確からしさの低い字があれば、その行を分けて読み直す */
const DOUBT = 0.95;

/** 縦書きで、上下に大きな余白をもつ字。隣との空きが広くても、空白があるとは限らない。 */
const FLAT = new Set(['一', '二', '三', 'ニ', 'ミ', 'へ', 'ヘ', 'つ', 'っ', 'ツ', 'ッ']);
/** 横書きで、左右に大きな余白をもつ字 */
const SLIM = new Set(['く', 'し', 'り', 'う', 'ト', 'ノ', 'リ', 'イ', 'ソ', 'レ', 'ン', '卜', '了', '小', '川']);
/** 細い線 1 本だけの字。小さな画像では薄く写り、何も書かれていないように見えることがある。 */
const THIN = { horizontal: new Set(Array.from('一ー―—－-')), vertical: new Set(Array.from('ー｜|1lI')) };
/** 小さく書く仮名。まわりに余白がある。 */
const SMALL = new Set(Array.from('ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー'));
const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
const isHan = (ch: string | undefined) => !!ch && /\p{Script=Han}/u.test(ch);

/**
 * 字のあいだの空きを、空白として文章に残すかどうか。
 * 1 字ぶんに近い空きは空白。それより狭い空き（半角ぶんほど）は、仮名のまわりの余白と見分けがつかないので、
 * 漢字に接しているときだけ空白とみなす（漢字は字の枠いっぱいに書かれるので、隣との空きは狭い）。
 */
export function isSpace(
  gap: number,
  thickness: number,
  before: string | undefined,
  after: string | undefined,
  vertical: boolean,
) {
  // 句読点や括弧は、字の枠の片側にしか形がない。その隣の空きは、空白ではなく字の一部。
  if (!isWordChar(before) || !isWordChar(after)) return false;
  if (vertical && (FLAT.has(before!) || FLAT.has(after!))) return false;
  // 薄く写った字は、空きの一部として測られている。その字のぶんを引く。
  const thin = vertical ? THIN.vertical : THIN.horizontal;
  gap -= ((thin.has(before!) ? 1 : 0) + (thin.has(after!) ? 1 : 0)) * thickness;
  if (gap >= WIDE * thickness) return true;
  if (gap < NARROW * thickness) return false;
  if (!isCJK(before) || !isCJK(after) || !(isHan(before) || isHan(after))) return false;
  if (SMALL.has(before!) || SMALL.has(after!)) return false;
  return vertical || !(SLIM.has(before!) || SLIM.has(after!));
}

/** 2 つの読み取り結果の、字の対応を取る。返すのは、食い違っている区間（a と b それぞれの [始まり, 終わり)）。 */
export function differences(a: string[], b: string[]): { a: [number, number]; b: [number, number] }[] {
  const n = a.length;
  const m = b.length;
  const cost = new Uint16Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = 0; i <= n; i++) cost[at(i, 0)] = i;
  for (let j = 0; j <= m; j++) cost[at(0, j)] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cost[at(i, j)] = Math.min(
        cost[at(i - 1, j - 1)] + (a[i - 1] === b[j - 1] ? 0 : 1),
        cost[at(i - 1, j)] + 1,
        cost[at(i, j - 1)] + 1,
      );
    }
  }
  const found: { a: [number, number]; b: [number, number] }[] = [];
  let i = n;
  let j = m;
  let open: { a: [number, number]; b: [number, number] } | null = null;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && cost[at(i, j)] === cost[at(i - 1, j - 1)]) {
      open = null;
      i--;
      j--;
      continue;
    }
    if (!open) found.unshift((open = { a: [i, i], b: [j, j] }));
    if (i > 0 && j > 0 && cost[at(i, j)] === cost[at(i - 1, j - 1)] + 1) {
      i--;
      j--;
    } else if (i > 0 && cost[at(i, j)] === cost[at(i - 1, j)] + 1) i--;
    else j--;
    open.a[0] = i;
    open.b[0] = j;
  }
  return found;
}

interface Cut {
  /** 空きの範囲（行の箱の端からの距離） */
  from: number;
  to: number;
  /** 空白かもしれない広い空き。そうでなければ、長い行を分けて読むための区切り。 */
  gap: boolean;
}

/**
 * 行をどこで分けて読むかを決める。
 * chars は、行をまとめて読んだ結果。split は、長い行を字のあいだで分けて読み直すかどうか。
 */
function planCuts(profile: Profile, chars: string[], split: boolean, vertical: boolean): Cut[] {
  const { blanks, thickness, typical, first, last } = profile;
  const count = chars.length;
  // 字間を空けて組んだ行では、ふつうの字間よりはっきり広いものだけを見る
  const least = Math.max(NARROW * thickness, Math.min(typical, 0.5 * thickness) + 0.2 * thickness);
  // 1 字ぶんに満たない空きは、前後の字しだいで空白になる。読み直す前に、まとめて読んだ結果から前後の字の見当をつけて、
  // 空白になりえないもの（句読点の隣、漢字が近くにないところ）を外しておく（読み直しには時間がかかるため）。
  const possible = ([from, to]: [number, number]) => {
    if (to - from >= WIDE * thickness) return true;
    const at = Math.round((count * ((from + to) / 2 - first)) / (last + 1 - first));
    if (!isWordChar(chars[at - 1]) || !isWordChar(chars[at])) return false;
    return chars.slice(Math.max(0, at - 2), at + 2).some((ch) => isSpace(to - from, thickness, ch, '字', vertical));
  };
  let wide = blanks.filter(([from, to]) => to - from >= least).filter(possible);
  // 空きだらけの行（字間を大きく空けた見出しや、表の行）は、1 字ぶんを超える空きだけを見る
  if (wide.length > 8) wide = wide.filter(([from, to]) => to - from >= WIDE * thickness);
  if (wide.length > 8) wide = [];
  const cuts: Cut[] = wide.map(([from, to]) => ({ from, to, gap: true }));
  // 空きで区切ったまとまりは、短い行のためのモデルで読む。長いまとまりを残すと、かえって読み違える。
  if (!split && cuts.length === 0) return cuts;

  // 広い空きで区切ったそれぞれが長ければ、字のあいだでさらに分ける
  const edges = [first, ...wide.flat(), last + 1];
  const inked = edges.reduce((sum, edge, i) => (i % 2 ? sum + edge - edges[i - 1] : sum), 0);
  for (let i = 0; i < edges.length; i += 2) {
    const from = edges[i];
    const to = edges[i + 1];
    const share = (count * (to - from)) / inked;
    if (share <= PIECE * 1.35) continue;
    const pieces = Math.ceil(share / PIECE);
    const reach = (1.5 * (to - from)) / share;
    for (let k = 1; k < pieces; k++) {
      const target = from + ((to - from) * k) / pieces;
      // 目あての位置のそばで、いちばん広い字間を選ぶ
      let best: [number, number] | null = null;
      for (const blank of blanks) {
        const centre = (blank[0] + blank[1]) / 2;
        if (blank[0] <= from || blank[1] >= to || Math.abs(centre - target) > reach) continue;
        if (!best || blank[1] - blank[0] > best[1] - best[0]) best = blank;
      }
      if (best && best[1] - best[0] >= 2 && !cuts.some((c) => c.from === best![0]))
        cuts.push({ from: best[0], to: best[1], gap: false });
    }
  }
  return cuts.sort((a, b) => a.from - b.from);
}

/**
 * 行頭の箇条書きの印（・）を探す。小さく薄い印は、行の検出でも文字認識でも落ちやすい。
 * data は、行の箱を左へ広げた範囲の画像。textStart は、その中での本文の始まり。contrast は、地と本文の明るさの差。
 * 印が見つかれば、その左端（data の中での位置）を返す。
 */
export function findBullet(
  data: ArrayLike<number>,
  width: number,
  height: number,
  textStart: number,
  contrast: number,
): number | null {
  const em = height;
  // 地の明るさは、この範囲のまんなかの値（印は小さいので、ほとんどが地）
  const all: number[] = [];
  for (let i = 0; i < width * height; i++) all.push(luminance(data, i));
  const ground = all.sort((a, b) => a - b)[all.length >> 1] ?? 0;
  // 印は本文より薄いことが多いので、地との差が小さくても拾う
  const threshold = Math.max(20, contrast * 0.25);
  const ink = (x: number, y: number) => Math.abs(luminance(data, y * width + x) - ground) > threshold;
  const limit = Math.min(width, Math.round(textStart - 0.35 * em));
  const runs: [number, number][] = [];
  for (let x = 0; x < limit; x++) {
    let any = false;
    for (let y = 0; y < height && !any; y++) any = ink(x, y);
    if (!any) continue;
    if (runs.length && runs[runs.length - 1][1] === x) runs[runs.length - 1][1] = x + 1;
    else runs.push([x, x + 1]);
  }
  // 本文の左にあるのが、小さなまとまり 1 つだけのとき
  if (runs.length !== 1) return null;
  const [x0, x1] = runs[0];
  if (x0 === 0 || x1 >= limit) return null;
  let top = height;
  let bottom = -1;
  let area = 0;
  for (let y = 0; y < height; y++) {
    for (let x = x0; x < x1; x++) {
      if (!ink(x, y)) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      area++;
    }
  }
  const w = x1 - x0;
  const h = bottom - top + 1;
  const middle = (top + bottom + 1) / 2 / height;
  const round = w >= 0.12 * em && w <= 0.6 * em && h >= 0.12 * em && h <= 0.6 * em && w / h >= 0.6 && w / h <= 1.7;
  return round && middle >= 0.3 && middle <= 0.75 && area >= 0.5 * w * h ? x0 : null;
}

/** 箇条書きの印の「-」として読まれうる字（細い横線 1 本） */
const DASH_LIKE = /^[一ー―—–－−-]\s*/u;

/**
 * 行頭の箇条書きの印（-）があるかどうか。細い線 1 本だけの印は、文字認識で落ちたり、「ー」「一」と読まれたりする。
 * 行のはじめに、短く平たい線が 1 本あり、そのあとが半角 1 字ぶんほど空いていれば、印とみなす。
 * 「一」や「ー」は、字の枠いっぱいの長さがあるので、長さで区別できる。
 * data は、行の箱の範囲の画像。profile は、その行の字のある位置（inkProfile）。
 */
export function findDash(
  data: ArrayLike<number>,
  width: number,
  height: number,
  profile: Pick<Profile, 'first' | 'blanks' | 'ground' | 'contrast'>,
): boolean {
  const blank = profile.blanks[0];
  if (!blank || blank[0] <= profile.first) return false;
  const em = height;
  const x0 = profile.first;
  const x1 = Math.min(width, blank[0]);
  const w = x1 - x0;
  if (w < 0.2 * em || w > 0.7 * em || blank[1] - blank[0] < 0.45 * em) return false;
  const threshold = profile.contrast * 0.5;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = x0; x < x1; x++) {
      if (Math.abs(luminance(data, y * width + x) - profile.ground) <= threshold) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (bottom < 0) return false;
  const h = bottom - top + 1;
  const middle = (top + bottom + 1) / 2 / height;
  return h <= 0.25 * em && w >= 2 * h && middle >= 0.3 && middle <= 0.7;
}

const count = (text: string) => Array.from(text.replace(/\s+/g, '')).length;

/**
 * 行を、字のあいだの空きで分けて読み直す。
 * - 長い行は、短く分けて読んだほうが読み違いが少ない（短い行のためのモデルのほうが正確）。
 * - 広い空きは、空白として文章に反映する。
 * 分けて読んだ結果は、行をまとめて読んだ結果と突き合わせる。区切りのそばで食い違うところは、
 * 字の途中で切ってしまったおそれがあるので、まとめて読んだほうを採る。
 */
async function readInPieces(
  image: unknown,
  line: DetectedLine,
  whole: Reading,
  reader: Reader,
  createSurface: CreateSurface,
): Promise<{ box: Box; segments: ReadLine['segments'] }> {
  const { box } = line;
  const single = { box, segments: [{ box, text: whole.text }] };
  const vertical = isVertical(box);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const thickness = vertical ? w : h;
  // 横書きの行は、左へ広げて切り出す（行頭の箇条書きの印を探すため）
  const lead = vertical ? 0 : Math.min(box.x0, Math.round(2.6 * thickness));
  const surface = createSurface(w + lead, h);
  const ctx = context(surface);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w + lead, h);
  ctx.drawImage(image as never, box.x0 - lead, box.y0, w + lead, h, 0, 0, w + lead, h);
  const pixels = ctx.getImageData(lead, 0, w, h).data;
  const profile = inkProfile(pixels, w, h, vertical);
  if (!profile) return single;

  const result = await pieces();
  if (!vertical && findDash(pixels, w, h, profile)) {
    // 行頭の「-」の印。読み落としていれば足し、「ー」や「一」と読んでいれば直す
    const [head, ...rest] = result.segments;
    const text = head.text.replace(DASH_LIKE, '');
    // 線を別の記号（= など）として読んでいるときは、そのままにする
    const read = text !== head.text || /^[\p{L}\p{N}]/u.test(head.text);
    if (text && read) {
      const x0 = box.x0 + profile.first;
      return { box: result.box, segments: [{ box: { ...head.box, x0 }, text: `- ${text}` }, ...rest] };
    }
  }
  if (!vertical && lead > 0 && !/^[^\p{L}\p{N}]/u.test(result.segments[0].text)) {
    const start = lead + profile.first;
    const bullet = findBullet(ctx.getImageData(0, 0, start, h).data, start, h, start, profile.contrast);
    if (bullet !== null) {
      const x0 = box.x0 - lead + bullet;
      const [head, ...rest] = result.segments;
      return { box: { ...result.box, x0 }, segments: [{ box: { ...head.box, x0 }, text: `・${head.text}` }, ...rest] };
    }
  }
  return result;

  async function pieces(): Promise<{ box: Box; segments: ReadLine['segments'] }> {
    const total = count(whole.text);
    if (total < 2 || (vertical ? h : w) < 3 * thickness) return single;
    // 分けて読み直すのは、読み違いがありそうな行だけ（はっきり読めた行まで読み直すと、時間が倍かかる）
    // いちばん長い行のためのモデルは読み違いが多い（同じ字を繰り返すなど）ので、それで読んだ行は必ず読み直す。
    const split = whole.tier === 100 || whole.chars.some((c) => c.p < DOUBT);
    const cuts = planCuts(
      profile!,
      whole.chars.map((c) => c.ch).filter((ch) => ch !== ' '),
      split,
      vertical,
    );
    if (cuts.length === 0) return single;

    // 分けたそれぞれを読む。字間の区切りはそのまんなかで分け、広い空きは、字のまわりに少し余白を残して切り出しから外す。
    const margin = (c: Cut) => Math.min((c.to - c.from) / 2, 0.15 * thickness);
    const starts = [0, ...cuts.map((c) => Math.round(c.gap ? c.to - margin(c) : (c.from + c.to) / 2))];
    const ends = [...cuts.map((c) => Math.round(c.gap ? c.from + margin(c) : (c.from + c.to) / 2)), vertical ? h : w];
    const parts: { box: Box; chars: Char[] }[] = [];
    for (let i = 0; i < starts.length; i++) {
      const part = vertical
        ? { ...box, y0: box.y0 + starts[i], y1: box.y0 + ends[i] }
        : { ...box, x0: box.x0 + starts[i], x1: box.x0 + ends[i] };
      let { chars } = await reader.read(part, 30);
      while (chars[0]?.ch === ' ') chars = chars.slice(1);
      while (chars[chars.length - 1]?.ch === ' ') chars = chars.slice(0, -1);
      parts.push({ box: part, chars });
    }

    // まとめて読んだ結果（a）と、分けて読んだ結果（b）を突き合わせる
    const a = whole.chars;
    const b = parts.flatMap((p, i) => p.chars.map((c) => ({ ...c, part: i })));
    // b の中での、区切りの位置（その区切りより前にある字の数）
    const borders: number[] = [];
    parts.forEach((p, i) => borders.push((borders[i - 1] ?? 0) + p.chars.length));
    borders.pop();
    const merged: { ch: string; part: number }[] = [];
    /** 空きの中に字があると分かった区切り（薄い字は、空きに見えることがある） */
    const occupied = new Set<number>();
    let differing = 0;
    let j = 0;
    const texts = a.map((c) => c.ch);
    for (const d of [
      ...differences(
        texts,
        b.map((c) => c.ch),
      ),
      null,
    ]) {
      // 一致しているところ
      for (const until = d ? d.b[0] : b.length; j < until; j++) merged.push({ ch: b[j].ch, part: b[j].part });
      if (!d) break;
      const [a0, a1] = d.a;
      const [b0, b1] = d.b;
      differing += Math.max(a1 - a0, b1 - b0);
      const touching = borders.map((at, k) => (b0 <= at && at <= b1 ? k : -1)).filter((k) => k >= 0);
      const atSeam = touching.some((k) => !cuts[k].gap);
      const atEdge = touching.length > 0 || b0 === 0 || b1 === b.length;
      const home = b0 === b1 ? (b0 > 0 ? b[b0 - 1].part : 0) : b[b0].part;
      const fromWhole = () => {
        for (let k = a0; k < a1; k++) merged.push({ ch: a[k].ch, part: home });
        if (b0 === b1 && texts.slice(a0, a1).some(isWordChar)) for (const k of touching) occupied.add(k);
      };
      const fromPieces = () => {
        for (let k = b0; k < b1; k++) merged.push({ ch: b[k].ch, part: b[k].part });
      };
      // 切り出しの端では、ないはずの字を読んでしまうことがある。端の字は、はっきり読めたときだけ信じる。
      const sure = b.slice(b0, b1).every((c) => c.p >= (atEdge ? 0.9 : 0.6));
      if (a1 - a0 === b1 - b0) {
        // 字数が同じなら、1 字ずつ、確からしいほうを採る
        for (let k = 0; k < a1 - a0; k++) {
          const better = b[b0 + k].p > a[a0 + k].p;
          merged.push({ ch: better ? b[b0 + k].ch : a[a0 + k].ch, part: b[b0 + k].part });
        }
      } else if (b0 === b1) {
        // 分けて読むと消えた字。小さな記号や薄い字は落ちやすいので、まとめて読んだほうを残す。
        // ただし、まとめて読んだほうが同じ字を繰り返しているとき（長い行で起きる読み違い）は、消えたままにする。
        const length = a1 - a0;
        const gone = texts.slice(a0, a1).join('');
        const stutter =
          gone === texts.slice(a0 - length, a0).join('') || gone === texts.slice(a1, a1 + length).join('');
        if (!stutter || atEdge) fromWhole();
      } else if (atSeam || !sure) {
        // 区切りのそばの食い違いは、字の途中で切ってしまったおそれがある。まとめて読んだほうを採る。
        fromWhole();
      } else {
        fromPieces();
      }
      j = b1;
    }
    // 大きく食い違うときは、分け方がおかしいか、分けたほうがうまく読めていない。まとめて読んだ結果をそのまま使う。
    if (differing > Math.max(2, 0.34 * total)) return single;

    // 広い空きで区切られたまとまりごとに、文字列にする
    const groups: { box: Box; text: string; gap: number }[] = [];
    parts.forEach((part, k) => {
      const text = merged
        .filter((c) => c.part === k)
        .map((c) => c.ch)
        .join('');
      const previous = groups[groups.length - 1];
      if (k > 0 && !cuts[k - 1].gap) {
        previous.text += text;
        previous.box = { ...previous.box, x1: part.box.x1, y1: part.box.y1 };
      } else {
        groups.push({
          box: part.box,
          text,
          gap: k > 0 && !occupied.has(k - 1) ? cuts[k - 1].to - cuts[k - 1].from : 0,
        });
      }
    });

    const segments: ReadLine['segments'] = [];
    /** まとめて読んだとき、前のまとまりとのあいだに半角の空白があった */
    let spaced = false;
    for (const group of groups) {
      const text = group.text.trim();
      const previous = segments[segments.length - 1];
      const apart: boolean = spaced || /^\s/.test(group.text);
      spaced = text ? /\s$/.test(group.text) : apart;
      if (!text) continue;
      if (!previous) {
        segments.push({ box: group.box, text });
        continue;
      }
      const before = Array.from(previous.text).pop();
      const after = Array.from(text)[0];
      const space = isSpace(group.gap, thickness, before, after, vertical);
      if (space && !(isCJK(before) && isCJK(after))) {
        // 欧文が離れて並んでいるところは、別々のまとまりにする（空白にするか桁の区切りにするかは、あとで幅から決める）
        segments.push({ box: group.box, text });
        continue;
      }
      // 和文どうしの空きは、全角の空白として残す。空白とみなさない狭い空きでは、読み取った半角の空白だけを残す。
      const blank = space ? '　'.repeat(Math.max(1, Math.round(group.gap / thickness - 0.2))) : apart ? ' ' : '';
      previous.text += blank + text;
      previous.box = { ...previous.box, x1: group.box.x1, y1: group.box.y1 };
    }
    return segments.length ? { box, segments } : single;
  }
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
  /**
   * 行を見つける前と、行を 1 つ読む前に呼ばれる。例外を投げると、そこで読むのをやめる。
   * 途中でやめられるようにするために使う（中断の知らせを受け取る間も、ここで作る）。
   */
  checkpoint?: () => Promise<void> | void;
}

/** これより幅の狭い行（高さに対する比）は、短い行（1〜3 字ほど）として扱う */
const SHORT = 2.6;
/** 表の中の短い行で、読み取りの確からしさがこれより低いものは、となりの行と並べて読み直す */
const SURE = 0.95;

/** 表の中の行を読んだ結果 */
interface CellRead {
  line: DetectedLine;
  text: string;
  confidence: number;
  /** lines の中の位置。読み取れなかったものとして捨てたときは -1 */
  at: number;
}

/**
 * 表の中の短い行を、確かに読めた行と並べて読み直す。
 * 文字認識のモデルは、1〜2 字だけの行をよく読み違える（まわりに字がないと、字の大きさや上下の位置が分からないため。
 * 「/」を「-」、「×」を「x」と読むなど）。同じ行に並ぶとなりのセルの字を左に置いて 1 つの行として読ませ、
 * 読み取った並びから、左に置いた字を除いた残りを採る。
 */
async function rereadDoubtful(
  image: unknown,
  height: number,
  reads: CellRead[],
  lines: ReadLine[],
  engine: Engine,
  options: ReadOptions,
): Promise<void> {
  const sure = reads.filter((r) => r.at >= 0 && r.confidence >= SURE && count(r.text) >= 2 && count(r.text) <= 12);
  for (const read of reads) {
    if (!read.line.short || (read.at >= 0 && read.confidence >= SURE)) continue;
    // 並べる相手を変えて、2 回まで読む
    const results: Reread[] = [];
    for (const beside of contextsFor(read.line, sure)) {
      await options.checkpoint?.();
      const result = await readBeside(image, height, beside, read.line, engine, options.createSurface);
      if (result) results.push(result);
      if (results.length === 2 || (result && (result.confidence >= 0.9 || result.text === read.text))) break;
    }
    const result = settle(read.at >= 0 ? read : null, results);
    if (!result) continue;
    const { box, score, cell } = read.line;
    const entry = { box, segments: [{ box, text: result.text }], vertical: false, score, cell, ...result };
    if (read.at >= 0) lines[read.at] = entry;
    else read.at = lines.push(entry) - 1;
    read.text = result.text;
    read.confidence = result.confidence;
  }
}

interface Reread {
  text: string;
  confidence: number;
}

/**
 * そのまま読んだ結果と、並べて読んだ結果（2 つまで）から、採るものを決める。そのまま読んだ結果のままでよければ null。
 * 並べて読んだほうが、字の大きさや位置が分かるぶん確か。2 つが食い違うときは、そのまま読んだ結果と合うほうを採る。
 */
export function settle(plain: Reread | null, results: Reread[]): Reread | null {
  const [first, second] = results;
  if (!first) return null;
  if (first.text === plain?.text) return null;
  if (first.confidence >= 0.9 || second?.text === first.text) return first;
  if (!second) return first.confidence >= 0.6 ? first : null;
  if (second.text === plain?.text) return null;
  const better = second.confidence > first.confidence ? second : first;
  return better.confidence >= 0.6 ? better : null;
}

interface Beside {
  line: DetectedLine;
  text: string;
  /** 読み直す行と、上下の位置がそろっている（同じ行に並んでいる） */
  aligned: boolean;
}

/**
 * 並べて読むための行を、よいものから順に選ぶ（3 つまで）。
 * 同じセルのすぐ上の行（折り返す前の、もとは左に続いていた字）がいちばんよく、
 * 次が同じ行に並ぶとなりのセルの行、その次が同じ表の近くの行。
 */
export function contextsFor(line: DetectedLine, sure: { line: DetectedLine; text: string }[]): Beside[] {
  const { cell, box } = line;
  const middle = (box.y0 + box.y1) / 2;
  const center = (b: Box) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const distance = (b: Box) => Math.hypot(center(b)[0] - center(box)[0], center(b)[1] - center(box)[1]);
  const inCell = (r: (typeof sure)[number]) => r.line.cell!.row === cell!.row && r.line.cell!.column === cell!.column;
  const rank = (r: (typeof sure)[number]) => {
    if (inCell(r) && r.line.box.y1 <= middle) return 0;
    return !inCell(r) && r.line.box.y0 <= middle && r.line.box.y1 >= middle ? 1 : 2;
  };
  return sure
    .filter((r) => r.line !== line && r.line.cell?.table === cell?.table)
    .sort((p, q) => rank(p) - rank(q) || distance(p.line.box) - distance(q.line.box))
    .slice(0, 3)
    .map((r) => ({ line: r.line, text: r.text, aligned: rank(r) === 1 }));
}

/** beside の行の右に line を並べて読み、line のぶんの読み取りを返す。並べて読めなかったときは null。 */
async function readBeside(
  image: unknown,
  height: number,
  beside: Beside,
  line: DetectedLine,
  engine: Engine,
  createSurface: CreateSurface,
): Promise<{ text: string; confidence: number } | null> {
  const a = beside.line.box;
  const b = line.box;
  // 上下の位置がそろっているときは、同じ高さの範囲を切り出す。そうでなければ、それぞれの行のまんなかをそろえる
  let tall = Math.max(a.y1 - a.y0, b.y1 - b.y0);
  let top = (box: Box) => Math.round((box.y0 + box.y1 - tall) / 2);
  if (beside.aligned) {
    const y0 = Math.min(a.y0, b.y0);
    tall = Math.max(a.y1, b.y1) - y0;
    top = () => y0;
  }
  const widths = [a.x1 - a.x0, b.x1 - b.x0];
  const surface = createSurface(widths[0] + widths[1], tall);
  const ctx = context(surface);
  // 画像の外にはみ出すぶんは、地の色で埋める
  const [red, green, blue] = Array.from(context(image as Surface).getImageData(b.x0, b.y0, 1, 1).data);
  ctx.fillStyle = `rgb(${red},${green},${blue})`;
  ctx.fillRect(0, 0, widths[0] + widths[1], tall);
  [a, b].forEach((box, i) => {
    const y0 = Math.max(0, top(box));
    const y1 = Math.min(height, top(box) + tall);
    ctx.drawImage(image as never, box.x0, y0, widths[i], y1 - y0, i * widths[0], y0 - top(box), widths[i], y1 - y0);
  });
  const whole = { x0: 0, y0: 0, x1: widths[0] + widths[1], y1: tall };
  const reading = await createReader(surface, engine, createSurface).read(whole, 30);
  return afterPrefix(reading.chars, beside.text);
}

/** 読み取った字の並びから、先頭の prefix を除いた残り。先頭が prefix でなければ null（空白の有無は問わない）。 */
export function afterPrefix(chars: Char[], prefix: string): { text: string; confidence: number } | null {
  let at = 0;
  for (const ch of prefix.replace(/\s+/g, '')) {
    while (chars[at]?.ch === ' ') at++;
    if (chars[at]?.ch !== ch) return null;
    at++;
  }
  const rest = chars.slice(at);
  const solid = rest.filter((c) => c.ch !== ' ');
  if (solid.length === 0) return null;
  return {
    text: rest
      .map((c) => c.ch)
      .join('')
      .trim(),
    confidence: solid.reduce((sum, c) => sum + c.p, 0) / solid.length,
  };
}

/**
 * 表の中の行を、セルごとに切り出した行に置き換える。
 * 行を見つけるモデルは、表の中では、となりのセルの文字や上下の行を 1 つの行にまとめたり、短い行を見落としたりするため。
 */
export function withTableLines(found: DetectedLine[], tables: Table[], em: number): DetectedLine[] {
  if (tables.length === 0) return found;
  const within = (box: Box, outer: Box) => {
    const x = (box.x0 + box.x1) / 2;
    const y = (box.y0 + box.y1) / 2;
    return x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1;
  };
  const lines = found.filter((line) => !tables.some((table) => within(line.box, table.box)));
  const pad = Math.max(2, Math.round(0.12 * em));
  tables.forEach((table, index) => {
    // 見つかっていた行のうち、セルから切り出した行のどれとも重ならないもの（地との差が小さくて、字として拾えなかった
    // 薄い字など）は、捨てずに、そのセルの行として読む
    const inked = table.cells.flatMap((cell) => cell.lines);
    for (const line of found) {
      if (!within(line.box, table.box)) continue;
      const { box } = line;
      const covered = inked.reduce((sum, ink) => {
        const w = Math.min(box.x1, ink.x1) - Math.max(box.x0, ink.x0);
        const h = Math.min(box.y1, ink.y1) - Math.max(box.y0, ink.y0);
        return w > 0 && h > 0 ? sum + w * h : sum;
      }, 0);
      const cell = table.cells.find((c) => within(box, c.box));
      if (!cell || covered > 0.1 * (box.x1 - box.x0) * (box.y1 - box.y0)) continue;
      lines.push({
        ...line,
        box: {
          x0: Math.max(cell.box.x0, box.x0),
          y0: Math.max(cell.box.y0, box.y0),
          x1: Math.min(cell.box.x1, box.x1),
          y1: Math.min(cell.box.y1, box.y1),
        },
        cell: { table: index, row: cell.row, column: cell.column, rows: table.rows, columns: table.columns },
      });
    }
    for (const cell of table.cells) {
      for (const ink of cell.lines) {
        const width = ink.x1 - ink.x0;
        const tall = ink.y1 - ink.y0;
        // 字のまわりに余白をつける。短い行は、左右を広めにとる（字が行の端まで詰まっていると、読み違えやすい）
        const height = tall + 2 * pad;
        const short = width < SHORT * height;
        const extra = short ? Math.round(0.25 * height) : pad;
        const chars = (2 * width) / tall;
        lines.push({
          box: {
            x0: Math.max(cell.box.x0, ink.x0 - extra),
            y0: Math.max(cell.box.y0, ink.y0 - pad),
            x1: Math.min(cell.box.x1, ink.x1 + extra),
            y1: Math.min(cell.box.y1, ink.y1 + pad),
          },
          ...(short && { short }),
          // まるい 1 字（「○」）。数字の 0 は縦に長い
          ...(width >= 0.88 * tall && width <= 1.15 * tall && width >= 0.5 * em && { round: true }),
          score: 1,
          tier: chars <= 25 ? 30 : chars <= 45 ? 50 : 100,
          title: false,
          cell: { table: index, row: cell.row, column: cell.column, rows: table.rows, columns: table.columns },
        });
      }
    }
  });
  return lines;
}

/** それだけで次の行へ送られた句読点の、読まれ方。丸い形は句点、払いの形は読点 */
const ORPHANS: [RegExp, string][] = [
  [/^[。｡.oO0〇○°]$/u, '。'],
  [/^[、,，]$/u, '、'],
];

/**
 * 行の終わりに入らず、それだけで次の行へ送られた句読点を探す（幅の狭い画面を写した画像で起きる）。
 * 小さすぎて、行として見つからないことがある。
 * いちばん右まで届いている行のすぐ下の、行の頭の位置に、小さな形が 1 つだけあり、どの行とも重ならないところを返す。
 * lines は、読み取った横書きの本文の行。taken は、読み取ったすべての行の箱。
 * 返すのは、形のある範囲（ink）と、その形のまんなかに穴があるかどうか（hollow。句点は輪の形）。
 */
export function findOrphans(
  data: ArrayLike<number>,
  width: number,
  height: number,
  lines: { box: Box; text: string }[],
  taken: Box[],
): { ink: Box; hollow: boolean }[] {
  if (lines.length < 2) return [];
  const em = median(lines.map((l) => l.box.y1 - l.box.y0));
  const sorted = [...lines].sort((a, b) => a.box.y0 - b.box.y0);
  const steps = sorted
    .slice(1)
    .map((l, i) => l.box.y0 - sorted[i].box.y0)
    .filter((step) => step > 0.8 * em && step < 2.2 * em);
  if (steps.length === 0) return [];
  const pitch = median(steps);
  const right = Math.max(...lines.map((l) => l.box.x1));
  const found: { ink: Box; hollow: boolean }[] = [];
  for (const { box, text } of lines) {
    // 右端まで届いていて、句読点や閉じ括弧で終わっていない行の下だけを見る
    if (box.x1 < right - 1.5 * em || /[、。，．.,！？!?）」』】〕》〉)\]]$/.test(text)) continue;
    const frame = {
      x0: Math.max(0, Math.round(box.x0 - 0.3 * em)),
      y0: Math.min(height, Math.round(box.y0 + pitch - 0.1 * em)),
      x1: Math.min(width, Math.round(box.x0 + 1.3 * em)),
      y1: Math.min(height, Math.round(box.y1 + pitch + 0.1 * em)),
    };
    if (frame.y1 - frame.y0 < 0.5 * em || frame.x1 - frame.x0 < em) continue;
    const overlaps = (o: Box) => o.x0 < frame.x1 && o.x1 > frame.x0 && o.y0 < frame.y1 && o.y1 > frame.y0;
    if (taken.some((o) => o !== box && overlaps(o))) continue;
    // 地の明るさ（まんなかの値）から離れたところが、形
    const lums: number[] = [];
    for (let y = frame.y0; y < frame.y1; y++)
      for (let x = frame.x0; x < frame.x1; x++) lums.push(luminance(data, y * width + x));
    const ordered = [...lums].sort((a, b) => a - b);
    const ground = ordered[ordered.length >> 1];
    const contrast = Math.max(ground - ordered[0], ordered[ordered.length - 1] - ground);
    if (contrast < 40) continue;
    const ink = { x0: frame.x1, y0: frame.y1, x1: frame.x0, y1: frame.y0 };
    const span = frame.x1 - frame.x0;
    lums.forEach((lum, i) => {
      if (Math.abs(lum - ground) <= contrast * 0.5) return;
      const x = frame.x0 + (i % span);
      const y = frame.y0 + Math.floor(i / span);
      ink.x0 = Math.min(ink.x0, x);
      ink.y0 = Math.min(ink.y0, y);
      ink.x1 = Math.max(ink.x1, x + 1);
      ink.y1 = Math.max(ink.y1, y + 1);
    });
    const w = ink.x1 - ink.x0;
    const h = ink.y1 - ink.y0;
    // 句読点の大きさの形が、まわりから離れて 1 つだけある（切り出した範囲の縁に触れていない）
    const small = w >= 0.08 * em && h >= 0.08 * em && w <= 0.5 * em && h <= 0.5 * em;
    const apart = ink.x0 > frame.x0 && ink.y0 > frame.y0 && ink.x1 < frame.x1 && ink.y1 < frame.y1;
    if (!small || !apart) continue;
    // 形のまんなか（3 つに分けたまんなか）が、形の濃さの半分より地に近ければ、穴
    let centre = 0;
    let count = 0;
    let peak = 0;
    lums.forEach((lum, i) => {
      const x = frame.x0 + (i % span);
      const y = frame.y0 + Math.floor(i / span);
      if (x < ink.x0 || x >= ink.x1 || y < ink.y0 || y >= ink.y1) return;
      const away = Math.abs(lum - ground);
      peak = Math.max(peak, away);
      if (x < ink.x0 + w / 3 || x >= ink.x1 - w / 3 || y < ink.y0 + h / 3 || y >= ink.y1 - h / 3) return;
      centre += away;
      count++;
    });
    found.push({ ink, hollow: count > 0 && centre / count < 0.5 * peak });
  }
  return found;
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
  await options.checkpoint?.();
  // 画像を、画素を読み書きするための canvas にいちど写しておく。
  // 受け取った画像（ImageBitmap）から行を切り出すたびに直接描くと、そのつど画像全体を読み戻すブラウザがあり、行の数だけ遅くなる。
  const source = options.createSurface(width, height);
  context(source).drawImage(image as never, 0, 0, width, height);
  image = source;
  const { input, scale } = detectionInput(image, width, height, options.createSurface);
  if (engine.prepare) {
    await engine.prepare();
    await options.checkpoint?.();
  }
  const found = linesFromDetections(await engine.detect(input), scale, width, height);
  // 罫線で囲まれた表があれば、その中は、セルごとに切り出した行を読む
  const em = median(found.map((line) => Math.min(line.box.x1 - line.box.x0, line.box.y1 - line.box.y0)));
  // 縦書きの紙面の表は、セルの中も縦書きのことが多く、行を切り出せないので、扱わない
  const upright = found.filter((line) => isVertical(line.box)).length * 2 > found.length;
  const pixels = found.length && !upright ? context(source).getImageData(0, 0, width, height).data : null;
  const tables = pixels ? findTables(pixels, width, height, em) : [];
  const detected = withTableLines(found, tables, em);
  const reader = createReader(image, engine, options.createSurface);
  const lines: ReadLine[] = [];
  const reads: CellRead[] = [];
  // 長い行から読む（最初の数行で紙面のようすを確かめるので、手がかりの多い行を先にする）
  const order = [...detected].sort((a, b) => longer(b.box) - longer(a.box));
  for (let i = 0; i < order.length; i++) {
    const line = order[i];
    await options.checkpoint?.();
    options.onProgress?.(i, order.length);
    const whole = await reader.read(line.box, line.tier);
    const text = whole.text.trim();
    // 飾りや図を行として拾ったものは、読み取りの確からしさが低い
    const junk = !text || whole.confidence < 0.5 || (line.score < 0.5 && whole.confidence < 0.9);
    if (!junk) {
      const read = line.short
        ? { box: line.box, segments: [{ box: line.box, text }] }
        : await readInPieces(image, line, trimmed(whole), reader, options.createSurface);
      // 縦か横かは、見つけたときの箱で決める（箇条書きの印のぶん箱を広げても変わらないように）
      const vertical = !line.cell && isVertical(line.box);
      lines.push({
        ...read,
        vertical,
        score: line.score,
        confidence: whole.confidence,
        ...(line.cell && { cell: line.cell }),
      });
    }
    if (line.cell) reads.push({ line, text, confidence: whole.confidence, at: junk ? -1 : lines.length - 1 });
    if (i + 1 === Math.min(SAMPLE, order.length) && options.proceed) {
      if (!options.proceed(lines.map((l) => l.segments.map((s) => s.text).join(' ')))) return null;
    }
  }
  await rereadDoubtful(image, height, reads, lines, engine, options);
  if (pixels) {
    // 次の行へ送られた句読点が、行として見つかっていなければ、そこだけを読んで足す
    const body = lines.filter((l) => !l.cell && !l.vertical);
    const texts = body.map((l) => ({ box: l.box, text: l.segments.map((s) => s.text).join('') }));
    const taken = lines.map((l) => l.box);
    for (const orphan of findOrphans(pixels, width, height, texts, taken)) {
      await options.checkpoint?.();
      // 形のまわりだけを切り出して読む（何も書かれていないところまで含めると、ない字を読んでしまう）
      const { ink: box, hollow } = orphan;
      const pad = Math.round(0.25 * (box.y1 - box.y0));
      const around = { x0: box.x0 - pad, y0: box.y0 - pad, x1: box.x1 + pad, y1: box.y1 + pad };
      const reading = await reader.read(around, 30);
      const read = ORPHANS.find(([shape]) => shape.test(reading.text.trim()))?.[1];
      if (!read) continue;
      // まんなかに穴があれば、句点（小さな句点は、読点と読まれることがある）
      const text = hollow ? '。' : read;
      lines.push({ box, segments: [{ box, text }], vertical: false, score: 0, confidence: reading.confidence });
    }
  }
  // 文字認識は、まるを数字の 0、ばつを英字の x と読むことがある
  const marked = new Set<number>();
  for (const { line, at } of reads) {
    const segment = line.round && at >= 0 ? lines[at].segments[0] : null;
    if (segment && /^[0OoＯ〇○]$/.test(segment.text)) {
      segment.text = '○';
      marked.add(line.cell!.table);
    }
  }
  for (const { line, at } of reads) {
    // まるのある表の、x だけのセルは、ばつ
    const segment = at >= 0 && line.short && marked.has(line.cell!.table) ? lines[at].segments[0] : null;
    if (segment && /^[xX]$/.test(segment.text)) segment.text = '×';
  }
  options.onProgress?.(order.length, order.length);
  return lines;
}

const longer = (b: Box) => Math.max(b.x1 - b.x0, b.y1 - b.y0);

/** 前後の空白を除く。 */
function trimmed(reading: Reading): Reading {
  let { chars } = reading;
  while (chars[0]?.ch === ' ') chars = chars.slice(1);
  while (chars[chars.length - 1]?.ch === ' ') chars = chars.slice(0, -1);
  return { ...reading, chars, text: chars.map((c) => c.ch).join('') };
}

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
