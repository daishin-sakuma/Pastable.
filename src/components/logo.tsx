import { cn } from 'cn';

/** 輪郭のスクワークル（超楕円）。1024 × 1024 の枠いっぱい */
const SQUIRCLE = 'M0 512C0 0 0 0 512 0s512 0 512 512 0 512-512 512S0 1024 0 512Z';

/** 図柄の P。brand/mark.svg と同じ輪郭 */
const P =
  'M545.227,172.882H187.495c-4.796,0-8.684,3.888-8.684,8.684v660.868c0,4.796,3.888,8.684,8.684,8.684h351.827c4.796,0,8.684-3.888,8.684-8.684v-55.663c0-4.717,3.766-8.545,8.481-8.675,151.347-4.164,274.939-119.433,292.138-267.171C870.251,325.168,732.239,172.882,545.227,172.882Z';

/**
 * P をずらす量。左が直線で右が丸く、右下が欠けた形なので、外形の中央に置くと左上に寄って見える。
 * 重心（478, 498）を枠の中心（512, 512）に合わせるには右へ 34、下へ 14 だが、それでは右に寄りすぎて見えるので、その半分にしている。
 */
const MOVE = 'translate(17 7)';

/**
 * Pastable のアイコン。ブラウザのタブに出るもの（public/favicon.svg）と同じで、スクワークルの中に P を置いてある。
 * 色は画面のテーマに合わせて反転する。元の図柄にある「Pastable.」の文字は、この大きさでは読めないので入れていない。
 * 大きさは、指定しなければ隣に並べる文字の文字サイズと同じ（1em）。
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1024 1024"
      className={cn('size-[1em] shrink-0', className)}
      aria-hidden="true"
    >
      <path className="fill-primary" d={SQUIRCLE} />
      <path className="fill-primary-foreground" transform={MOVE} d={P} />
    </svg>
  );
}
