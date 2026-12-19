import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[transform,background-color,border-color,color] duration-120 ease-[var(--ease-spring-out)] outline-none select-none cursor-pointer focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 active:not-aria-[haspopup]:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-accent text-primary-foreground [@media(hover:hover)]:hover:bg-accent-hover active:bg-accent-hover",
        outline:
          "border-border bg-surface text-ink [@media(hover:hover)]:hover:bg-surface-2 [@media(hover:hover)]:hover:border-border-strong aria-expanded:bg-surface-2",
        secondary:
          "bg-surface-2 text-ink border-border [@media(hover:hover)]:hover:bg-surface-3 aria-expanded:bg-surface-3",
        ghost:
          "[@media(hover:hover)]:hover:bg-surface-2 [@media(hover:hover)]:hover:text-foreground aria-expanded:bg-surface-2",
        destructive:
          "bg-status-danger-soft text-status-danger-fg border-status-danger/30 [@media(hover:hover)]:hover:bg-status-danger/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        link: "text-primary underline-offset-4 [@media(hover:hover)]:hover:underline",
      },
      size: {
        default:
          "h-9 max-sm:min-h-10 gap-2 px-3.5 has-[>svg:first-child:not(:only-child)]:pl-2.5 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-7 max-sm:min-h-10 gap-1 rounded-sm px-2.5 text-xs in-data-[slot=button-group]:rounded-sm has-[>svg:first-child:not(:only-child)]:pl-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 max-sm:min-h-10 gap-1.5 rounded-md px-3 text-[13px] in-data-[slot=button-group]:rounded-md has-[>svg:first-child:not(:only-child)]:pl-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-2 rounded-md px-4 has-[>svg:first-child:not(:only-child)]:pl-3 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-9 max-sm:min-h-10 max-sm:min-w-10 rounded-md",
        "icon-xs":
          "size-7 max-sm:min-h-10 max-sm:min-w-10 rounded-sm in-data-[slot=button-group]:rounded-sm [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm":
          "size-8 max-sm:min-h-10 max-sm:min-w-10 rounded-md in-data-[slot=button-group]:rounded-md",
        "icon-lg": "size-10 rounded-md",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
