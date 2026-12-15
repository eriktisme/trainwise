import type { CSSProperties, ReactNode } from 'react'

import type { Theme } from '../lib/theme-css'
import { colours } from './tokens'

/** One theme's colours as `--color-*` variables, so light and dark can sit side by side. */
export function ThemeFrame({
  theme,
  children,
  className = '',
}: {
  readonly theme: Theme
  readonly children: ReactNode
  readonly className?: string
}) {
  const variables = Object.fromEntries(
    Object.entries(colours[theme]).map(([name, value]) => [
      `--color-${name}`,
      value,
    ])
  ) as CSSProperties
  return (
    <div
      style={variables}
      className={`bg-(--color-background) text-(--color-foreground) ${className}`}
    >
      {children}
    </div>
  )
}
