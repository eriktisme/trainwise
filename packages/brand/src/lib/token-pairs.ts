import { contrastRatio, thresholds, type ContrastUse } from './contrast'
import type { Colours, Theme } from './theme-css'

/**
 * The pairs the app puts on screen, the single list both the Contrast page and
 * `token-contrast.spec.ts` read, so the page cannot show a pass the spec disagrees with.
 */
export interface TokenPair {
  readonly foreground: string
  readonly background: string
  readonly use: ContrastUse
  /** Where a person meets this pair in the app. */
  readonly where: string
  /** A theme in which the pair misses its bar, and why; the spec holds failures to exactly these. */
  readonly knownGaps?: Partial<Record<Theme, string>>
}

const text = (
  foreground: string,
  background: string,
  where: string
): TokenPair => ({ foreground, background, use: 'body', where })

const zones = [1, 2, 3, 4, 5, 6, 7].map((zone) =>
  text(
    `zone-${zone}-foreground`,
    `zone-${zone}`,
    `A label on Zone ${zone} in a Workout's steps.`
  )
)

export const tokenPairs: readonly TokenPair[] = [
  text('foreground', 'background', 'Body text on a screen.'),
  text('foreground', 'surface', 'Text on a card.'),
  text('foreground', 'sheet', 'Text on a sheet.'),
  text('foreground', 'sheet-raised', 'Text on a card inside a sheet.'),
  text('muted', 'background', 'Captions on a screen.'),
  text('muted', 'surface', 'Captions on a card.'),
  text('muted', 'sheet', 'Captions on a sheet.'),
  text('muted', 'sheet-raised', 'Captions on a card inside a sheet.'),
  text('accent', 'background', 'A link or a plain button on a screen.'),
  text('accent', 'surface', 'A link on a card.'),
  text('accent', 'accent-soft', 'A chosen chip or option.'),
  text('accent-foreground', 'accent', 'The label on the filled button.'),
  text('background', 'foreground', 'The label on an inverted toast.'),
  text('background', 'danger', 'The label on a destructive button.'),
  text('caution', 'background', 'A Missed Workout or a warning line.'),
  text('caution', 'surface', 'A warning inside a card.'),
  text('caution', 'caution-soft', 'A warning banner.'),
  text('positive', 'background', 'A done mark and its words.'),
  text('positive', 'positive-soft', 'A done banner.'),
  ...zones,
  {
    foreground: 'run',
    background: 'background',
    use: 'nonText',
    where: "Run's dot and bars in the Week and Analytics.",
  },
  {
    foreground: 'ride',
    background: 'background',
    use: 'nonText',
    where: "Ride's dot and bars in the Week and Analytics.",
  },
  {
    foreground: 'strength',
    background: 'background',
    use: 'nonText',
    where: "Strength's dot and bars in the Week and Analytics.",
    knownGaps: {
      light:
        'The light green keeps the five data colours apart, even to colour-blind eyes, so Strength always has its name beside it and a table behind it.',
    },
  },
  {
    foreground: 'fitness',
    background: 'background',
    use: 'nonText',
    where: 'The Fitness line in Analytics.',
  },
  {
    foreground: 'fatigue',
    background: 'background',
    use: 'nonText',
    where: 'The dashed Fatigue line in Analytics.',
  },
]

export interface Measurement {
  readonly pair: TokenPair
  readonly theme: Theme
  readonly ratio: number
  readonly passes: boolean
}

export const measure = (
  colours: Colours,
  theme: Theme,
  pair: TokenPair
): Measurement => {
  const ratio = contrastRatio(
    colours[pair.foreground] ?? '',
    colours[pair.background] ?? ''
  )
  return { pair, theme, ratio, passes: ratio >= thresholds[pair.use] }
}

export const describePair = ({ pair, theme }: Measurement): string =>
  `${pair.foreground} on ${pair.background}, ${theme}`
