import {
  Text as NativeText,
  type TextProps as NativeTextProps,
} from 'react-native'

import { lineHeight } from './layout'
import { holdNames } from './names'

/*
 * The text roles a screen is written in. React Native has no default font,
 * so every role names `font-sans`, which is Inter; text that skips this
 * component falls back to the system font.
 */
const VARIANTS = {
  title: 'text-4xl font-bold',
  heading: 'text-lg font-semibold',
  body: 'text-base',
  caption: 'text-sm',
  // A form field's name, above it.
  label: 'text-sm font-semibold',
} as const

export type TextVariant = keyof typeof VARIANTS

const TONES = {
  foreground: 'text-foreground',
  muted: 'text-muted',
  // A live state that needs attention, such as a Workout missed; never emphasis.
  caution: 'text-caution',
  // Something that went well, such as a Win; never emphasis.
  positive: 'text-positive',
  // An action that erases something, such as deleting the account; never emphasis.
  danger: 'text-danger',
  // What the one accent action concerns, such as a day a waiting change moves; never emphasis.
  accent: 'text-accent',
} as const

// A caption is muted; every other role is foreground unless `tone` says otherwise.
const DEFAULT_TONE: Record<TextVariant, keyof typeof TONES> = {
  title: 'foreground',
  heading: 'foreground',
  body: 'foreground',
  caption: 'muted',
  label: 'foreground',
}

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
  label: undefined,
}

// Each role's line height at the default text size, in points, as `--text-*--line-height` in @repo/brand's quiet.css sets it.
const LINE_HEIGHT: Record<TextVariant, number> = {
  title: 34,
  heading: 24,
  body: 22,
  caption: 18,
  label: 18,
}

/** How tall one line of a role is at this text size, so a mark beside it can centre on its first line. */
export const firstLineHeight = (variant: TextVariant, fontScale: number) =>
  lineHeight(LINE_HEIGHT[variant], fontScale, MAX_SCALE[variant])

export interface TextProps extends NativeTextProps {
  readonly variant?: TextVariant
  /** The colour, when it differs from the role's own, such as a caption-sized problem in foreground. */
  readonly tone?: keyof typeof TONES
}

/**
 * A line or paragraph in one of the app's text roles. `className` is for
 * layout, such as `text-center`; the role sets the size and weight, and
 * `tone` the colour, since two colour classes on one element do not say which wins.
 * Text is never cut short with `numberOfLines`, so a number at the largest
 * text size wraps rather than losing its digits. Words may take no more
 * lines than there are of them, so a word too long for the line at the
 * largest text sizes, such as Zevenheuvelenloop, shrinks the text to fit
 * rather than breaking at whatever letter reaches the edge.
 */
// Each place a line may break between words: a space, a hyphen or a slash.
const wordsIn = (text: string) => text.trim().split(/[\s/-]+/u).length

export function Text({
  variant = 'body',
  tone,
  className,
  children,
  ...props
}: TextProps) {
  const isHeader = variant === 'title' || variant === 'heading'
  const words = typeof children === 'string' ? children : undefined
  const shown = words === undefined ? children : holdNames(words)
  const fitted = words !== undefined
  return (
    <NativeText
      accessibilityRole={isHeader ? 'header' : undefined}
      // VoiceOver and Maestro read the words as written, without word joiners.
      accessibilityLabel={shown === words ? undefined : words}
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      adjustsFontSizeToFit={fitted}
      numberOfLines={fitted ? wordsIn(words) : undefined}
      {...props}
      className={`font-sans ${VARIANTS[variant]} ${TONES[tone ?? DEFAULT_TONE[variant]]} ${className ?? ''}`}
    >
      {shown}
    </NativeText>
  )
}
