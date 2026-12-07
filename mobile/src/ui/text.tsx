import {
  Text as NativeText,
  type TextProps as NativeTextProps,
} from 'react-native'

/*
 * The text roles a screen is written in. React Native has no default font,
 * so every role names `font-sans`, which is Inter; text that skips this
 * component falls back to the system font.
 */
const VARIANTS = {
  title: 'text-4xl font-bold text-foreground',
  heading: 'text-lg font-semibold text-foreground',
  body: 'text-base text-foreground',
  caption: 'text-sm text-muted',
} as const

export type TextVariant = keyof typeof VARIANTS

export interface TextProps extends NativeTextProps {
  readonly variant?: TextVariant
}

/**
 * A line or paragraph in one of the app's text roles. `className` is for
 * layout, such as `text-center`; the role sets the size, weight and colour.
 * Text is never cut short with `numberOfLines`, so a number at the largest
 * text size wraps rather than losing its digits.
 */
export function Text({ variant = 'body', className, ...props }: TextProps) {
  const isHeader = variant === 'title' || variant === 'heading'
  return (
    <NativeText
      accessibilityRole={isHeader ? 'header' : undefined}
      // iOS grows its large titles to about twice their size at the largest
      // text size, not the three and a half times body text grows, so a
      // screen title still fits a word to a line.
      maxFontSizeMultiplier={variant === 'title' ? 2 : undefined}
      {...props}
      className={`font-sans ${VARIANTS[variant]} ${className ?? ''}`}
    />
  )
}
