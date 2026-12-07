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

/*
 * How far each role grows with the text size. iOS grows its large titles to
 * about twice their size at the largest setting, not the three and a half
 * times body text grows, so a screen title still fits a word to a line.
 * Headings stop near the size body text reaches, as iOS's do, so a section
 * heading never outgrows the screen title above it.
 */
const MAX_SCALE: Record<TextVariant, number | undefined> = {
  title: 2,
  heading: 3.1,
  body: undefined,
  caption: undefined,
}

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
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      {...props}
      className={`font-sans ${VARIANTS[variant]} ${className ?? ''}`}
    />
  )
}
