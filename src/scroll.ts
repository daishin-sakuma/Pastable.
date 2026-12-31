/** 動きはじめと止まりぎわをゆるやかにする（ease-in-out） */
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** 戻る距離に応じた、動きの長さ（ミリ秒）。近くても短すぎず、遠くても待たせない */
export const glideDuration = (distance: number) => Math.min(1000, 400 + distance * 0.3);

/** いま動いているものを止める手続き。動いていなければ null */
let stop: (() => void) | null = null;

/**
 * ページのいちばん上まで、なめらかに戻る。
 * ブラウザに任せる（`behavior: 'smooth'`）と、速さや曲線がブラウザごとに違い、設定によっては一瞬で飛ぶので、自前で動かす。
 * - 動いているあいだは、スクロールの吸い付き（scroll-snap）を切る（途中の位置が、近い区切りへ飛ばされるため）
 * - 途中でホイール・指・キー・ボタン（スクロールバーをつかむ、など）の操作があれば、そこで止めて、あとは利用者に任せる
 * - 動きを減らす設定のときは、動かさずに移る
 */
export function glideToTop() {
  stop?.();
  const from = window.scrollY;
  if (from <= 0) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof requestAnimationFrame !== 'function') {
    window.scrollTo(0, 0);
    return;
  }

  const root = document.documentElement;
  const snap = root.style.scrollSnapType;
  root.style.scrollSnapType = 'none';
  const duration = glideDuration(from);
  const interruptions = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  let frame = 0;
  let start: number | null = null;

  const finish = () => {
    cancelAnimationFrame(frame);
    for (const type of interruptions) window.removeEventListener(type, finish);
    root.style.scrollSnapType = snap;
    stop = null;
  };
  const step = (now: number) => {
    start ??= now;
    const progress = Math.min(1, (now - start) / duration);
    window.scrollTo(0, Math.round(from * (1 - ease(progress))));
    if (progress < 1) frame = requestAnimationFrame(step);
    else finish();
  };

  for (const type of interruptions) window.addEventListener(type, finish, { passive: true });
  stop = finish;
  frame = requestAnimationFrame(step);
}
