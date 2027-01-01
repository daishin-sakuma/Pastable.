/**
 * 画像の中の、罫線で囲まれた表を見つける。
 *
 * 行を見つけるモデルは、表の中では、となりのセルの文字や上下の行を 1 つの行にまとめたり、
 * 短い行（「/」だけの行など）を見落としたりする。罫線から表の枠を読み取れれば、セルごとに、
 * 字のある高さを調べて行を切り出せる。
 *
 * 読み取るのは、外枠と、すべての列・行を区切る罫線がそろった表（画面の写しや、きれいに取り込んだ紙面）。
 * セルが結合された表、罫線の欠けた表、傾いた写真の表は、表として扱わない。
 */

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TableCell {
  row: number;
  column: number;
  /** セルの内側（罫線を除いた範囲） */
  box: Box;
  /** セルの中の行（字のある範囲）。上から順 */
  lines: Box[];
}

export interface Table {
  /** 外枠 */
  box: Box;
  rows: number;
  columns: number;
  cells: TableCell[];
}

/** 罫線。along は罫線の向きに沿った範囲、across は太さの範囲 */
interface Rule {
  along: [number, number];
  across: [number, number];
}

const luminance = (data: ArrayLike<number>, i: number) =>
  Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);

/** 明るさの分布の、下から share のところの値 */
function quantile(histogram: Uint32Array, total: number, share: number): number {
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += histogram[v];
    if (acc >= total * share) return v;
  }
  return 255;
}

const center = (range: [number, number]) => (range[0] + range[1]) / 2;

/** これより多くの線が見つかる画像は、表を探す対象にしない */
const MAX_RULES = 6000;

/**
 * まっすぐで細い線を探す。
 * @param at 線の向きに沿った位置 a と、それに直交する位置 b の画素が、線の上にあるか
 */
function findRules(
  at: (a: number, b: number) => boolean,
  length: number,
  breadth: number,
  minLength: number,
  maxThickness: number,
): Rule[] {
  /** すぐ手前の列まで続いていた線 */
  let active: Rule[] = [];
  const rules: Rule[] = [];
  // 太いもの（図や写真の中の面）は、罫線ではない
  const close = (rule: Rule) => {
    if (rule.across[1] - rule.across[0] + 1 <= maxThickness) rules.push(rule);
  };
  for (let b = 0; b < breadth; b++) {
    const next: Rule[] = [];
    const add = (run: [number, number]) => {
      if (run[1] - run[0] + 1 < minLength) return;
      // すぐ手前の列で同じ範囲に続いていた線の、太さぶんとして数える
      const i = active.findIndex(
        (rule) =>
          Math.min(rule.along[1], run[1]) - Math.max(rule.along[0], run[0]) >=
          0.8 * Math.max(rule.along[1] - rule.along[0], run[1] - run[0]),
      );
      if (i >= 0) {
        const [rule] = active.splice(i, 1);
        rule.along = [Math.min(rule.along[0], run[0]), Math.max(rule.along[1], run[1])];
        rule.across[1] = b;
        next.push(rule);
      } else {
        next.push({ along: run, across: [b, b] });
      }
    };
    let start = -1;
    for (let a = 0; a <= length; a++) {
      const on = a < length && at(a, b);
      if (on && start < 0) start = a;
      if (!on && start >= 0) {
        add([start, a - 1]);
        start = -1;
      }
    }
    active.forEach(close);
    active = next;
    // 線だらけの画像（写真や網かけ）は、表を探す対象にしない
    if (rules.length > MAX_RULES) return [];
  }
  active.forEach(close);
  return rules;
}

/**
 * 同じ線の切れ端をつなぐ。
 * - 罫線は、直交する罫線と交わるところで途切れて見つかる（明るさの段差で探しているため）。一直線に並ぶものをつなぐ。
 * - 太い罫線や二重の罫線、罫線のすぐとなりから色が敷かれているところは、線が 2 本に見える。ごく近くに並ぶものを 1 本にまとめる。
 * @param gap つなぐ切れ目の長さ
 * @param distance 1 本にまとめる線どうしの間隔
 */
function joinRules(rules: Rule[], gap: number, distance: number): Rule[] {
  const sorted: (Rule | null)[] = rules
    .map((rule): Rule => ({ along: [...rule.along], across: [...rule.across] }))
    .sort((p, q) => p.across[0] - q.across[0]);
  // つないだ結果、さらにつなげるようになることがあるので、何度か繰り返す
  for (let pass = 0, changed = true; changed && pass < 4; pass++) {
    changed = false;
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      if (!p) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        const q = sorted[j];
        if (!q) continue;
        // 太さの向きに並べてあるので、離れたものが出てきたら、その先に相手はいない
        if (q.across[0] - p.across[1] > distance) break;
        const apart = Math.max(p.across[0], q.across[0]) - Math.min(p.across[1], q.across[1]);
        const between = Math.max(p.along[0], q.along[0]) - Math.min(p.along[1], q.along[1]);
        const shorter = Math.min(p.along[1] - p.along[0], q.along[1] - q.along[0]);
        // 一直線に並んでいる（太さの範囲が重なり、切れ目が短い）か、並んで走っている（間隔が狭く、長さの大半が重なる）
        if (!((apart <= 1 && between <= gap) || (apart <= distance && -between >= 0.8 * shorter))) continue;
        p.along = [Math.min(p.along[0], q.along[0]), Math.max(p.along[1], q.along[1])];
        p.across = [Math.min(p.across[0], q.across[0]), Math.max(p.across[1], q.across[1])];
        sorted[j] = null;
        changed = true;
      }
    }
  }
  return sorted.filter((rule): rule is Rule => rule !== null);
}

/**
 * セルの中の、字のある行を切り出す。
 * @param ink セルの内側の、字のある画素（幅 × 高さ）
 */
function cellLines(ink: Uint8Array, width: number, height: number, em: number): Box[] {
  // 字のある高さの範囲
  const bands: [number, number][] = [];
  let start = -1;
  for (let y = 0; y <= height; y++) {
    let filled = false;
    if (y < height) for (let x = 0; x < width && !filled; x++) filled = ink[y * width + x] === 1;
    if (filled && start < 0) start = y;
    if (!filled && start >= 0) {
      bands.push([start, y - 1]);
      start = -1;
    }
  }
  // 行間が詰まっていて、上下の行がつながって見える範囲は、字のいちばん少ない高さで分ける
  const count = (y: number) => {
    let n = 0;
    for (let x = 0; x < width; x++) n += ink[y * width + x];
    return n;
  };
  for (let i = 0; i < bands.length; i++) {
    const [y0, y1] = bands[i];
    if (y1 - y0 + 1 <= 1.7 * em) continue;
    const from = y0 + Math.round(0.6 * em);
    const to = y1 - Math.round(0.6 * em);
    let at = -1;
    let least = Infinity;
    let most = 0;
    for (let y = y0; y <= y1; y++) {
      const n = count(y);
      most = Math.max(most, n);
      if (y >= from && y <= to && n < least) [at, least] = [y, n];
    }
    if (at < 0 || least > 0.25 * most) continue;
    bands.splice(i, 1, [y0, at - 1], [at + 1, y1]);
    i--;
  }
  // 「二」「＝」「：」や、点のある字だけの行は、字の中に何もない高さがある。小さな範囲どうしが近ければ、1 つの行にまとめる
  const small = (band: [number, number]) => band[1] - band[0] + 1 < 0.6 * em;
  for (let i = 1; i < bands.length;) {
    const [a, b] = [bands[i - 1], bands[i]];
    if ((small(a) || small(b)) && b[0] - a[1] - 1 <= 0.6 * em && b[1] - a[0] + 1 <= 1.25 * em) {
      bands.splice(i - 1, 2, [a[0], b[1]]);
    } else {
      i++;
    }
  }
  const boxes = bands.map(([y0, y1]) => {
    let x0 = width;
    let x1 = -1;
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < width; x++) {
        if (!ink[y * width + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
    }
    return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  });
  // ごく小さいもの（紙の汚れ）は、字として扱わない
  return boxes.filter((box) => Math.max(box.x1 - box.x0, box.y1 - box.y0) >= 0.15 * em);
}

/**
 * 画像から、罫線で囲まれた表を見つける。
 * @param em 本文の 1 字ぶんの大きさ（見つかった行の高さの中央値）
 */
export function findTables(data: ArrayLike<number>, width: number, height: number, em: number): Table[] {
  if (!(em > 0) || width < 4 * em || height < 3 * em) return [];
  const total = width * height;
  const lum = new Uint8Array(total);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    lum[i] = luminance(data, i);
    histogram[lum[i]]++;
  }
  // 文字の少ない画像でも明暗の差を見積もれるように、ごく端の値を使う
  const ground = quantile(histogram, total, 0.5);
  const contrast = Math.max(ground - quantile(histogram, total, 0.0005), quantile(histogram, total, 0.9995) - ground);
  if (contrast < 40) return [];

  // 罫線と、色を敷いた範囲の端を、明るさの段差として拾う（罫線は文字より薄い色で引かれていることが多い）。
  // 小さい画像は拡大してあって線がにじんでいるので、少し離れた画素と比べる。
  const faint = Math.max(12, contrast * 0.08);
  const step = Math.max(1, Math.round(em / 20));
  const edgeAcross = (x: number, y: number) =>
    y >= step && Math.abs(lum[y * width + x] - lum[(y - step) * width + x]) > faint;
  const edgeAlong = (x: number, y: number) =>
    x >= step && Math.abs(lum[y * width + x] - lum[y * width + x - step]) > faint;
  // セルの幅ぶんの長さがあれば、線として拾う（字の画は、長くても 1 字ぶん）
  const minLength = 1.5 * em;
  const maxThickness = Math.max(4, Math.round(0.3 * em)) + step;
  const join = (rules: Rule[]) =>
    joinRules(rules, maxThickness + 2, 0.3 * em).filter((r) => r.along[1] - r.along[0] >= 3 * em);
  const horizontal = join(findRules(edgeAcross, width, height, minLength, maxThickness));
  const vertical = join(findRules((y, x) => edgeAlong(x, y), height, width, minLength, maxThickness));
  if (horizontal.length < 3 || vertical.length < 3) return [];

  // 交わる線どうしを、1 つの表にまとめる
  const tolerance = maxThickness + 2;
  const crosses = (h: Rule, v: Rule) =>
    v.across[0] >= h.along[0] - tolerance &&
    v.across[1] <= h.along[1] + tolerance &&
    h.across[0] >= v.along[0] - tolerance &&
    h.across[1] <= v.along[1] + tolerance;
  const groupOfH = horizontal.map(() => -1);
  const groupOfV = vertical.map(() => -1);
  let groups = 0;
  const spread = (h: number, group: number) => {
    const stack: ['h' | 'v', number][] = [['h', h]];
    groupOfH[h] = group;
    while (stack.length) {
      const [kind, i] = stack.pop()!;
      if (kind === 'h') {
        vertical.forEach((v, j) => {
          if (groupOfV[j] >= 0 || !crosses(horizontal[i], v)) return;
          groupOfV[j] = group;
          stack.push(['v', j]);
        });
      } else {
        horizontal.forEach((other, j) => {
          if (groupOfH[j] >= 0 || !crosses(other, vertical[i])) return;
          groupOfH[j] = group;
          stack.push(['h', j]);
        });
      }
    }
  };
  horizontal.forEach((_, i) => {
    if (groupOfH[i] < 0) spread(i, groups++);
  });

  const tables: Table[] = [];
  for (let group = 0; group < groups; group++) {
    const hs = horizontal.filter((_, i) => groupOfH[i] === group).sort((p, q) => center(p.across) - center(q.across));
    const vs = vertical.filter((_, i) => groupOfV[i] === group).sort((p, q) => center(p.across) - center(q.across));
    if (hs.length < 3 || vs.length < 3) continue;
    const [left, right] = [vs[0], vs[vs.length - 1]];
    const [top, bottom] = [hs[0], hs[hs.length - 1]];
    // どの線も、表の端から端まで届いていること（セルが結合された表や、罫線の欠けた表は扱わない）
    const full =
      hs.every((h) => h.along[0] <= left.across[1] + tolerance && h.along[1] >= right.across[0] - tolerance) &&
      vs.every((v) => v.along[0] <= top.across[1] + tolerance && v.along[1] >= bottom.across[0] - tolerance);
    if (!full) continue;

    const rows = hs.length - 1;
    const columns = vs.length - 1;
    const cells: TableCell[] = [];
    let filled = 0;
    let touching = 0;
    let sound = true;
    for (let row = 0; row < rows && sound; row++) {
      for (let column = 0; column < columns && sound; column++) {
        const box = {
          x0: vs[column].across[1] + 2,
          y0: hs[row].across[1] + 2,
          x1: vs[column + 1].across[0] - 1,
          y1: hs[row + 1].across[0] - 1,
        };
        const w = box.x1 - box.x0;
        const h = box.y1 - box.y0;
        if (w < 4 || h < 4) {
          sound = false;
          break;
        }
        // セルの地の色（見出しの行に色が敷かれていることがある）
        const local = new Uint32Array(256);
        for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) local[lum[y * width + x]]++;
        const base = quantile(local, w * h, 0.5);
        const ink = new Uint8Array(w * h);
        let count = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (Math.abs(lum[(box.y0 + y) * width + box.x0 + x] - base) <= 0.3 * contrast) continue;
            ink[y * w + x] = 1;
            count++;
          }
        }
        const lines = count >= 4 ? cellLines(ink, w, h, em) : [];
        // 字より大きなもの（図）が入っているセルがあれば、表として扱わない
        if (lines.some((line) => line.y1 - line.y0 > 2.5 * em)) sound = false;
        if (lines.length) {
          filled++;
          // 字は、セルの端から離して書かれる。端に届いているものは、字ではなく図の線
          const edge = lines.some((line) => line.x0 === 0 || line.x1 === w) || lines[0].y0 === 0;
          if (edge || lines[lines.length - 1].y1 === h) touching++;
        }
        cells.push({
          row,
          column,
          box,
          lines: lines.map((line) => ({
            x0: box.x0 + line.x0,
            y0: box.y0 + line.y0,
            x1: box.x0 + line.x1,
            y1: box.y0 + line.y1,
          })),
        });
      }
    }
    // 字のあるセルが少ないもの、セルの端まで何かが描かれているもの（グラフの目盛り線など）は、表ではない
    if (!sound || filled < Math.max(2, 0.4 * rows * columns) || touching > 0.25 * filled) continue;
    tables.push({
      box: { x0: left.across[0], y0: top.across[0], x1: right.across[1] + 1, y1: bottom.across[1] + 1 },
      rows,
      columns,
      cells,
    });
  }
  return tables;
}
