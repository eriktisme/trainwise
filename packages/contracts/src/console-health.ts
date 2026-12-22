import type { Bounded } from './console-delivery'
import type { InterruptionType, Restriction } from './interruptions'

/** Why TrainWise judged or proposed something: the Training Engine's code with its values, without any ID or words of the Athlete's. */
export interface ConsoleReason {
  /** Such as `pain-eased`. */
  readonly code: string
  readonly params: Readonly<Record<string, string | number>>
}

/** One day's Readiness as judged, without what was measured. */
export interface ConsoleReadiness {
  readonly day: string
  /** Null when there was too little to judge. */
  readonly judgement: 'ready' | 'go-easier' | 'easy-only' | null
  readonly reasons: readonly ConsoleReason[]
}

/** One day's Check-in. */
export interface ConsoleCheckIn {
  readonly day: string
  readonly answers: readonly {
    readonly question: string
    /** Null while not answered. */
    readonly answer: 'worse' | 'usual' | 'better' | 'it-hurts' | null
  }[]
}

/** An illness, injury or surgery Interruption, which are the kinds that are health data. */
export interface ConsoleTimeOff {
  readonly type: InterruptionType
  readonly startsOn: string
  /** Null while it runs until cleared. */
  readonly endsOn: string | null
  readonly restriction: Restriction | null
}

/** A Version or Proposal by when it was drafted, as the Season Plan tab lists it, with its reasons. */
export interface ConsoleReasoned {
  readonly draftedAt: string
  readonly reasons: readonly ConsoleReason[]
}

/** What the health data gate shows of an Athlete while it is open; each list is newest first. */
export interface HealthData {
  /** Until it closes, by the database's clock, since the browser's may be wrong. */
  readonly secondsLeft: number
  readonly readiness: Bounded<ConsoleReadiness>
  /** Only days something was asked. */
  readonly checkIns: Bounded<ConsoleCheckIn>
  readonly timeOff: Bounded<ConsoleTimeOff>
  /** This Week's Training Load, planned and done, over the days an accepted Season Plan covers; null when it covers none. */
  readonly week: {
    readonly startsOn: string
    readonly endsOn: string
    /** Fewer than 7 when the Season Plan starts or ends inside the Week. */
    readonly daysCovered: number
    readonly plannedLoad: number
    readonly doneLoad: number
  } | null
  /** Each Version's trade-offs. */
  readonly versions: Bounded<ConsoleReasoned>
  readonly proposals: Bounded<ConsoleReasoned>
}
