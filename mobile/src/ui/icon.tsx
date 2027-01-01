import { useWindowDimensions, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { withUniwind } from 'uniwind'

import { lineHeight, markSize } from './layout'
import { firstLineHeight, type TextVariant } from './text'

// Lets `colorClassName`, such as `accent-muted`, set the colour the strokes draw in.
const TintedSvg = withUniwind(Svg)

/* Outline icons on a 24-point grid, drawn as the designs draw them. */
const PATHS = {
  home: 'M3 11l9-7 9 7M5 10v10h14V10',
  plan: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  coach: 'M4 5h16v11H9l-5 4z',
  analytics: 'M5 20V11M12 20V5M19 20v-6',
  // A trace of effort, for the Activities done.
  activities: 'M3 12h4l3-7 4 14 3-7h4',
  // A Goal Event's flag.
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  back: 'M15 6l-6 6 6 6',
  forward: 'M9 6l6 6-6 6',
  check: 'M5 12l5 5 9-10',
  cross: 'M6 6l12 12M18 6L6 18',
  external:
    'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5',
  caution:
    'M12 9v4M12 17h.01M10.3 4.2L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 4.2a2 2 0 00-3.4 0z',
  send: 'M12 19V5M5 12l7-7 7 7',
  // Ends what the Coach is writing: solid, drawn as squares inside each other, since an empty one reads as a checkbox.
  stop: 'M7 7h10v10H7zM8.5 8.5h7v7h-7zM10 10h4v4h-4zM11.5 11.5h1v1h-1z',
  offline:
    'M3 3l18 18M8.5 16.4a5 5 0 016.9 0M12 20h.01M5 12.5a10 10 0 014.4-2.3M14.6 10.3a10 10 0 014.4 2.2M2 8.8a15 15 0 013.6-2.3M10 5.1a15 15 0 0112 3.7',
  clock: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12v10H6z',
  // Telling TrainWise something changed, such as pain or time off.
  plus: 'M12 5v14M5 12h14',
  bell: 'M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 003.4 0',
  'bell-off':
    'M13.7 21a2 2 0 01-3.4 0M18 8a6 6 0 00-9.3-5M6 8c0 7-3 9-3 9h14M3 3l18 18',
  // Readiness's three words: on as planned, easing off, and an easy swell.
  ready: 'M5 12h14M13 6l6 6-6 6',
  'go-easier': 'M4 7c7 0 8 10 16 10M16 13l4 4-4 4',
  'easy-only': 'M3 12c3-4 6-4 9 0s6 4 9 0',
  // A Conversation's actions: pin it to the top, archive it out of the list, or delete it.
  pin: 'M12 17v5M9 4h6l-1 6 4 3v2H6v-2l4-3z',
  archive: 'M3 4h18v4H3zM5 8v11a1 1 0 001 1h12a1 1 0 001-1V8M10 12h4',
  trash:
    'M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 001 1h8a1 1 0 001-1l1-12M9 7V4h6v3',
  up: 'M6 15l6-6 6 6',
  // A Win: a small burst, so good news is told apart by its shape as well as its colour.
  celebrate:
    'M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M5.6 18.4l2.5-2.5M15.9 8.1l2.5-2.5',
  down: 'M6 9l6 6 6-6',
  // How a Forecast moved over a Week, and a Week not kept, told by shape as well as words.
  'arrow-up': 'M12 19V5M5 12l7-7 7 7',
  'arrow-down': 'M12 5v14M19 12l-7 7-7-7',
  dash: 'M6 12h12',
  share: 'M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5',
  // Liking and avoiding an exercise: a heart, and a struck circle.
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
  avoid: 'M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8',
  // Where a row is held to drag it.
  grip: 'M5 9h14M5 15h14',
} as const

export type IconName = keyof typeof PATHS

interface IconProps {
  readonly name: IconName
  /** Its size in points at the default text size; it grows with the text, as `markSize` says. */
  readonly size: number
  /** The colour, as an accent class such as `accent-muted`. */
  readonly colorClassName: string
  /**
   * The role of the text beside it, or for text set in another size its line
   * height in points, so it centres on that text's first line however many lines follow.
   */
  readonly line?: TextVariant | number
  /** How many times it may grow, when the words beside it stop growing sooner, such as a tab's label. */
  readonly most?: number
}

/**
 * An icon always sits beside words that say the same thing, so VoiceOver and
 * TalkBack skip it. It grows with the text size, within `markSize`'s limit,
 * so it never shrinks to a speck beside large words.
 */
export function Icon({ name, size, colorClassName, line, most }: IconProps) {
  const { fontScale } = useWindowDimensions()
  const side = markSize(size, fontScale, most)
  const first =
    typeof line === 'number'
      ? lineHeight(line, fontScale)
      : line === undefined
        ? 0
        : firstLineHeight(line, fontScale)
  const box = Math.max(side, first)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: side, height: box }}
      className="justify-center"
    >
      <TintedSvg
        width={side}
        height={side}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        colorClassName={colorClassName}
      >
        <Path d={PATHS[name]} />
      </TintedSvg>
    </View>
  )
}
