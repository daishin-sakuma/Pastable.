import type { SVGProps } from 'react';

/**
 * 並べ替えのつまみに使う、点が 2 列 × 3 段に並んだアイコン。
 * Heroicons にこの形がないので、Heroicons の 16px（solid）の「縦に 3 点」と同じ枠・同じ塗り方に合わせて描いている。
 */
export function GripVerticalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" {...props}>
      <circle cx="5.5" cy="3" r="1.25" />
      <circle cx="10.5" cy="3" r="1.25" />
      <circle cx="5.5" cy="8" r="1.25" />
      <circle cx="10.5" cy="8" r="1.25" />
      <circle cx="5.5" cy="13" r="1.25" />
      <circle cx="10.5" cy="13" r="1.25" />
    </svg>
  );
}
