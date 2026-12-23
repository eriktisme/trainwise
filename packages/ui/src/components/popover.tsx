'use client'

import { Popover as PopoverPrimitive } from 'radix-ui'
import type { ComponentProps } from 'react'

import { cn } from '../lib/utils'

export const Popover = (
  props: ComponentProps<typeof PopoverPrimitive.Root>
) => <PopoverPrimitive.Root data-slot="popover" {...props} />

export const PopoverTrigger = (
  props: ComponentProps<typeof PopoverPrimitive.Trigger>
) => <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />

export const PopoverClose = (
  props: ComponentProps<typeof PopoverPrimitive.Close>
) => <PopoverPrimitive.Close data-slot="popover-close" {...props} />

export const PopoverContent = ({
  className,
  align = 'center',
  sideOffset = 4,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'z-50 flex w-72 flex-col gap-2.5 rounded-lg border border-border bg-background p-2.5 text-sm text-foreground shadow-md outline-hidden',
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
)
