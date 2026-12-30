import { cn } from "cn"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

/**
 * いくつかの選択肢から 1 つを選ぶ、横に並んだ切り替え。
 * くぼんだ台の上で、選ばれているものだけが浮いて見える。幅は等分で、常にどれか 1 つが選ばれている。
 */
function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  ...props
}: {
  value: T
  onValueChange: (value: T) => void
  options: readonly { value: T; label: string; lang?: string }[]
  className?: string
  "aria-labelledby"?: string
  "aria-label"?: string
}) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="segmented-control"
      type="single"
      value={value}
      // 選ばれているものをもう一度押しても、選択を外さない
      onValueChange={(next) => next && onValueChange(next as T)}
      className={cn(
        "grid h-8 auto-cols-[minmax(0,1fr)] grid-flow-col rounded-lg bg-muted p-[3px]",
        className
      )}
      {...props}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={option.value}
          lang={option.lang}
          data-slot="segmented-control-item"
          className="inline-flex items-center justify-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-[color,background-color,box-shadow] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm dark:data-[state=on]:bg-foreground/15 dark:data-[state=on]:shadow-none"
        >
          {option.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  )
}

export { SegmentedControl }
