import * as React from 'react';
import { cn } from 'cn';
import { Progress as ProgressPrimitive } from 'radix-ui';

/**
 * 進みぐあいのバー（shadcn/ui の Progress）。value は 0〜100。
 * どこまで進んだかが分からないあいだは value を null にすると、短い帯が左右に流れ続ける。
 */
function Progress({
  className,
  value,
  ...props
}: Omit<React.ComponentProps<typeof ProgressPrimitive.Root>, 'value'> & { value: number | null }) {
  const amount = value === null ? null : Math.min(100, Math.max(0, value));
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={amount}
      className={cn('relative h-1 w-full overflow-hidden rounded-full bg-primary/15', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full bg-primary transition-transform duration-150 ease-out data-[state=indeterminate]:w-2/5 data-[state=indeterminate]:animate-progress data-[state=indeterminate]:rounded-full motion-reduce:transition-none motion-reduce:data-[state=indeterminate]:animate-none"
        style={amount === null ? undefined : { transform: `translateX(-${100 - amount}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
