import type { Sport } from './activities'
import type { ConsoleConnection, ConsoleDelivery } from './console-checks'

/** The first rows of a list, and whether more are stored than these. */
export interface Bounded<Row> {
  readonly rows: readonly Row[]
  readonly more: boolean
}

/** A Provider, connected or not. */
export interface ConsoleProvider {
  readonly provider: ConsoleConnection['provider']
  /** Null when the Athlete has no Connection to it. */
  readonly connection: Omit<ConsoleConnection, 'provider'> | null
  /**
   * When TrainWise first stored its newest Activity from here, as an ISO time; null when it has none.
   * Not when the Provider was last heard from, which nothing records.
   */
  readonly newActivityAt: string | null
}

/** What became of an Activity on a day a Season Plan covers. */
export type ConsoleMatch =
  | {
      readonly status: 'matched' | 'replaced'
      /** The day of the Workout, as YYYY-MM-DD. */
      readonly workoutDate: string
    }
  | { readonly status: 'unmatched' | 'extra' | 'not-training' }

/** An Activity without its name, which the Athlete may have typed, or anything their body did. */
export interface ConsoleActivity {
  readonly id: string
  /** The Athlete's own day, as YYYY-MM-DD. */
  readonly date: string
  readonly sport: Sport
  readonly durationSeconds: number
  /** Null when no Season Plan covers its day, or matching has yet to run. */
  readonly match: ConsoleMatch | null
}

/** What an Athlete's Activities and Delivery tab shows. */
export interface DeliveryTab {
  /** Every Provider there is, Intervals.icu first. */
  readonly providers: readonly ConsoleProvider[]
  /** How the Import from Intervals.icu stands; null when none ever ran. */
  readonly imported: 'running' | 'done' | 'failed' | null
  /** Newest first. */
  readonly activities: Bounded<ConsoleActivity>
  /** Runs, rides and Goal Events, those that went wrong first, then soonest first. */
  readonly toIntervals: Bounded<ConsoleDelivery>
  /** Strength, in the same order; the check on Delivery does not cover it. */
  readonly toHevy: Bounded<ConsoleDelivery>
}
