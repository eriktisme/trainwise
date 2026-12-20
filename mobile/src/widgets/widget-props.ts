// What the app writes and the Today widget draws. The widget's runtime bundles this file too, so it imports nothing but types.
import type { Sport } from '@/ui/sport'

/** The next Workout after the day shown: "Tomorrow" or "Thu", its Sport, its title and how long it is. */
export interface WidgetNext {
  readonly when: string
  readonly sport: string
  readonly title: string
  readonly minutes: string | null
}

/**
 * What the Today widget draws for one day. Every value is already in words,
 * since the widget runs apart from the app and can import nothing.
 */
export interface TodayProps {
  /** A Workout ahead, one done, a rest day, or a line with the mark when there is no Workout to show. */
  readonly kind: 'planned' | 'done' | 'rest' | 'note'
  /** Colours the dot and the step strip; null when no Sport is shown. */
  readonly sport: Sport | null
  /** "Today · Run", "Today", or "TrainWise" beside the mark. */
  readonly eyebrow: string
  /** The Workout's or Goal Event's name, "Rest day", or what the note says. */
  readonly title: string
  /** "55 min · 4 × 8 min", why rest matters, or the note's second line. */
  readonly line: string
  /** "Z4", which only the medium size has room for. */
  readonly target: string | null
  /** "On your watch" or "In Hevy", once it is there. */
  readonly watch: string | null
  /** The Workout's steps as bars by intensity, as Home draws them; empty with no steps. */
  readonly bars: readonly {
    readonly minutes: number
    readonly level: number
    readonly work: boolean
  }[]
  /** A done Workout: "Done as planned" and whether it was done in full. */
  readonly result: {
    readonly headline: string
    readonly positive: boolean
    /** "56 min of 55". */
    readonly time: string
    /** "4 of 4 blocks on pace · load 68 of 65", which only the medium size shows. */
    readonly compare: string | null
  } | null
  readonly next: WidgetNext | null
  /** "As of Mon" once the entry's day is later than the day it was written. */
  readonly asOf: string | null
}

/** What the widget shows signed out: no Workout and nothing about the person. */
export const SIGNED_OUT: TodayProps = {
  kind: 'note',
  sport: null,
  eyebrow: 'TrainWise',
  title: "Sign in to see today's workout",
  line: 'Your plan shows here once you sign in on this phone.',
  target: null,
  watch: null,
  bars: [],
  result: null,
  next: null,
  asOf: null,
}
