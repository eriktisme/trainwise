import type { EntitlementKind, EntitlementStore } from './entitlements'

/** A check with no answer, and why: its source took too long or failed, or what is stored cannot settle it. Never shown as a pass or a fail. */
export interface Unchecked<Why extends string = never> {
  readonly outcome: 'could not check'
  readonly why: 'timed out' | 'failed' | Why
}

interface Answered {
  readonly outcome: 'pass' | 'fail'
}

/** Can the Coach answer? No while the Athlete has it off or has no access, or once they reach the Spend Cap. */
export interface CoachCheck extends Answered {
  /** Whether the Athlete turned the Coach on. */
  readonly on: boolean
  /** Whether they lack the access to TrainWise it needs. */
  readonly withoutAccess: boolean
  /** What this month's calls cost, with the most any running one may, in millionths of a dollar. */
  readonly spentMicros: number
  /** Their own Spend Cap this month. */
  readonly capMicros: number
  /** The most it can be raised to for a month. */
  readonly highestCapMicros: number
  /** The first day of the next month, in UTC as the Spend Cap counts it, as YYYY-MM-DD. */
  readonly resetsOn: string
}

/** A Connection as the console shows it, without the account it is to; `lostAt` is an ISO time, or null while it works. */
export interface ConsoleConnection {
  readonly provider: 'intervals.icu' | 'hevy'
  readonly connectedAt: string
  readonly lostAt: string | null
}

/** Are all their Activities arriving? */
export interface ActivitiesCheck extends Answered {
  /** Every Provider they connected, lost ones included; without Intervals.icu their runs and rides do not arrive. */
  readonly connections: readonly ConsoleConnection[]
  /** The first full copy of their history from Intervals.icu gave up part way. */
  readonly importFailed: boolean
  /** When the newest Activity from Intervals.icu was first stored, as an ISO time; null when none is. */
  readonly newActivityAt: string | null
}

/** One Workout or Goal Event sent to a Provider. */
export interface ConsoleDelivery {
  /** The day it is planned for, in the Athlete's own calendar. */
  readonly date: string
  /** `stopped` when the run sending it ended without an answer. */
  readonly status: 'sending' | 'sent' | 'failed' | 'stopped'
  readonly failure:
    | 'unreachable'
    | 'no calendar access'
    | 'not connected'
    | 'routine limit'
    | null
  /** When it last changed, as an ISO time. */
  readonly at: string
  /** Whether it is a race of theirs rather than a Workout. */
  readonly goalEvent: boolean
  /** It failed or was never answered, which is what fails the check on Delivery. */
  readonly wrong: boolean
}

/** What is sent to one Provider: runs, rides and Goal Events to Intervals.icu, strength to Hevy. */
export interface ProviderDeliveries {
  readonly provider: ConsoleConnection['provider']
  /** Nothing is sent unless it is `working`. */
  readonly connection: 'working' | 'lost' | 'none'
  /** Soonest first; a past day's are forgotten by the next night's run. */
  readonly deliveries: readonly ConsoleDelivery[]
}

/** Is Delivery working? */
export interface DeliveryCheck extends Answered {
  /** Intervals.icu always, and Hevy only once they connected it, since it is theirs to choose. */
  readonly providers: readonly ProviderDeliveries[]
}

/** Is the plan in order? No without an accepted Season Plan, or while a Draft waits. */
export interface PlanCheck extends Answered {
  /** When they accepted the current Version, as an ISO time; null when they never accepted one. */
  readonly acceptedAt: string | null
  /** When the Draft that waits for them was made; null when none does. */
  readonly draftWaitingSince: string | null
}

/** Do they have access? No once a subscription or free time ended, or from launch day without either. */
export interface AccessCheck extends Answered {
  /** Null without access, and before launch for one who never had any, whom nothing is held back from. */
  readonly kind: EntitlementKind | null
  /** Where the current subscription was bought, or the last one; null for free access and with none. */
  readonly store: EntitlementStore | null
  /** When access ends or ended, as an ISO time; null when it has no end or never began. */
  readonly endsAt: string | null
  readonly renews: boolean
  /** Its end has passed within the hour a store gets to renew it, so it still gives access. */
  readonly renewalDue: boolean
}

/** What an Athlete's page checks first, each on its own, so one that fails or stalls leaves the others their answer. */
export interface AthleteChecks {
  readonly coach: CoachCheck | Unchecked
  readonly activities: ActivitiesCheck | Unchecked<'importing' | 'no import'>
  readonly delivery:
    | DeliveryCheck
    | Unchecked<'nothing sent' | 'nothing sent to hevy'>
  readonly plan: PlanCheck | Unchecked
  readonly access: AccessCheck | Unchecked
}
