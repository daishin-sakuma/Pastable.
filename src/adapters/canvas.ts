/** 画像を描く canvas の大きさの決め方と、使い終えた canvas の片づけ。 */

/**
 * canvas に確保する画素数の上限。
 * iOS の Safari（と、iOS の上のすべてのブラウザ）は 16,777,216 画素（4096 × 4096）までしか確保できない。
 * これを超えると、描画先を得られないか、何も描かれない。端数を丸めても超えないよう、少し下に置く。
 */
export const MAX_CANVAS_PIXELS = 16_000_000;
/** canvas の 1 辺の上限 */
export const MAX_CANVAS_SIDE = 16_384;

/**
 * width × height の画像を scale 倍で描くときの、実際に使う倍率。
 * 画素数と辺の長さが上限を超えるときは、収まるところまで下げる（画素の多い写真や、縦に長いスクリーンショット）。
 */
export function fitScale(width: number, height: number, scale: number): number {
  if (!(width > 0 && height > 0)) return scale;
  return Math.min(scale, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)), MAX_CANVAS_SIDE / Math.max(width, height));
}

/** 使い終えた canvas のメモリを、すぐに返す（大きさを 0 にすると、画素の領域が解放される）。 */
export function releaseCanvas(canvas: { width: number; height: number }) {
  canvas.width = 0;
  canvas.height = 0;
}
