/**
 * 文字認識の前処理。
 * 濃い地に白抜きの文字（見出しの帯など）は、そのままではほとんど読み取れない。
 * 濃く塗りつぶされた領域を見つけ、その中だけ「白地に黒い文字」になるよう明暗を入れ替える。
 */

/** RGBA の画素データ（canvas の getImageData と同じ並び） */
export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const luminance = (data: Pixels['data'], i: number) => (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;

/** 大津の方法で、明暗を二分するしきい値を求める。 */
function otsu(histogram: number[], total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];
  let sumBack = 0;
  let weightBack = 0;
  let best = 0;
  let first = 127;
  let last = 127;
  for (let t = 0; t < 256; t++) {
    weightBack += histogram[t];
    if (weightBack === 0) continue;
    const weightFore = total - weightBack;
    if (weightFore === 0) break;
    sumBack += t * histogram[t];
    const diff = sumBack / weightBack - (sum - sumBack) / weightFore;
    const between = weightBack * weightFore * diff * diff;
    if (between > best * (1 + 1e-9)) {
      best = between;
      first = t;
      last = t;
    } else if (between >= best * (1 - 1e-9)) {
      last = t;
    }
  }
  // 明暗のあいだに何もない範囲があるときは、その中ほどを取る
  return (first + last) / 2;
}

/**
 * 濃い地に明るい文字が載っている領域を見つけ、白地に黒い文字へ置き換える（画素を直接書き換える）。
 * 置き換えた領域を返す。
 */
export function invertDarkRegions(image: Pixels): Region[] {
  const { data, width, height } = image;
  // 縮小した明るさの画像で領域を探す（文字の線は細いので、縮小すると地の濃さだけが残る）
  const cell = Math.max(2, Math.round(Math.max(width, height) / 400));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const small = new Float32Array(cols * rows);
  const counts = new Uint32Array(cols * rows);
  const histogram = new Array<number>(256).fill(0);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / cell) * cols;
    for (let x = 0; x < width; x++) {
      const lum = luminance(data, (y * width + x) * 4);
      histogram[Math.round(lum)]++;
      const k = row + Math.floor(x / cell);
      small[k] += lum;
      counts[k]++;
    }
  }
  for (let k = 0; k < small.length; k++) small[k] /= counts[k] || 1;
  const threshold = otsu(histogram, width * height);

  const dark = new Uint8Array(cols * rows);
  for (let k = 0; k < small.length; k++) dark[k] = small[k] < threshold ? 1 : 0;

  // つながった濃い領域ごとに調べる
  const label = new Int32Array(cols * rows).fill(-1);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < dark.length; start++) {
    if (!dark[start] || label[start] !== -1) continue;
    const id = start;
    let size = 0;
    let c0 = cols;
    let c1 = 0;
    let r0 = rows;
    let r1 = 0;
    stack.push(start);
    label[start] = id;
    while (stack.length) {
      const k = stack.pop()!;
      const c = k % cols;
      const r = (k - c) / cols;
      size++;
      if (c < c0) c0 = c;
      if (c > c1) c1 = c;
      if (r < r0) r0 = r;
      if (r > r1) r1 = r;
      const neighbors = [c > 0 ? k - 1 : -1, c < cols - 1 ? k + 1 : -1, r > 0 ? k - cols : -1, r < rows - 1 ? k + cols : -1];
      for (const n of neighbors) {
        if (n >= 0 && dark[n] && label[n] === -1) {
          label[n] = id;
          stack.push(n);
        }
      }
    }
    const w = c1 - c0 + 1;
    const h = r1 - r0 + 1;
    // 文字が入るだけの大きさがあり、ほぼ塗りつぶされているものだけを対象にする
    if (w * h < cols * rows * 0.004 || h * cell < 16 || w < h * 1.2) continue;
    if (size / (w * h) < 0.55) continue;

    // 領域の内側（塗りと、塗りに囲まれた文字の部分）。外周から塗り以外をたどって届くところは外側。
    const inside = new Uint8Array(w * h).fill(1);
    const at = (c: number, r: number) => (r - r0) * w + (c - c0);
    const visit = (c: number, r: number) => {
      if (c < c0 || c > c1 || r < r0 || r > r1) return;
      if (label[r * cols + c] === id || !inside[at(c, r)]) return;
      inside[at(c, r)] = 0;
      stack.push(r * cols + c);
    };
    for (let c = c0; c <= c1; c++) {
      visit(c, r0);
      visit(c, r1);
    }
    for (let r = r0; r <= r1; r++) {
      visit(c0, r);
      visit(c1, r);
    }
    while (stack.length) {
      const k = stack.pop()!;
      const c = k % cols;
      const r = (k - c) / cols;
      visit(c - 1, r);
      visit(c + 1, r);
      visit(c, r - 1);
      visit(c, r + 1);
    }

    // 元の解像度で、地の濃さと文字の明るさを測る
    const local = new Array<number>(256).fill(0);
    let pixels = 0;
    const x0 = c0 * cell;
    const y0 = r0 * cell;
    const x1 = Math.min(width, (c1 + 1) * cell);
    const y1 = Math.min(height, (r1 + 1) * cell);
    for (let y = y0; y < y1; y++) {
      const r = Math.floor(y / cell);
      for (let x = x0; x < x1; x++) {
        if (!inside[at(Math.floor(x / cell), r)]) continue;
        local[Math.round(luminance(data, (y * width + x) * 4))]++;
        pixels++;
      }
    }
    const percentile = (p: number) => {
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += local[v];
        if (acc >= pixels * p) return v;
      }
      return 255;
    };
    const ground = percentile(0.5);
    const light = percentile(0.98);
    let darkPixels = 0;
    for (let v = 0; v < threshold; v++) darkPixels += local[v];
    // 地が濃く（画素の 6 割以上）、その上に十分明るいものが載っている領域だけを置き換える。
    // 白地に黒い文字の行は、文字の線が占める割合が小さいのでここで外れる。
    if (darkPixels / pixels < 0.6 || light - ground < 50) continue;

    const span = light - ground;
    for (let y = y0; y < y1; y++) {
      const r = Math.floor(y / cell);
      for (let x = x0; x < x1; x++) {
        if (!inside[at(Math.floor(x / cell), r)]) continue;
        const i = (y * width + x) * 4;
        const v = Math.min(1, Math.max(0, (luminance(data, i) - ground) / span));
        const out = Math.round(255 * (1 - v));
        data[i] = out;
        data[i + 1] = out;
        data[i + 2] = out;
      }
    }
    regions.push({ x0, y0, x1, y1 });
  }
  return regions;
}
