import type {
  EnduranceSport,
  GoalEvent,
  Interruption,
  StrengthFocus,
} from './inputs'
import { ENDURANCE_LOAD_PER_MINUTE } from './intensity'
import type { PhaseKind, WeekKind } from './plan'
import type { TemplateName } from './templates'

export const ENDURANCE_SPORTS: readonly EnduranceSport[] = [
  'running',
  'cycling',
]

/*
 * Every number the engine decides with, in one place. The README gives the
 * coaching basis of each; a change here changes plans, so it bumps the version.
 */

/** No Week holds more than this times the busiest of the four Weeks before it. */
export const RAMP_CAP = 1.1
export const RAMP_WINDOW_WEEKS = 4

/** What a loading Week aims for over the last one, kept under the cap so rounding never meets it. */
export const GROWTH = 1.07

/** Any Week may hold two hours of easy training, so a restart from nothing is never stuck at zero. */
export const FLOOR_LOAD = Math.round(120 * ENDURANCE_LOAD_PER_MINUTE)

/** While time off leaves only some Sports, any one may still hold an hour of easy training, so a Sport the Athlete barely did lately is never stuck at zero. */
export const SPORT_FLOOR_LOAD = Math.round(60 * ENDURANCE_LOAD_PER_MINUTE)

/** Three loading Weeks, then one recovery Week. */
export const RECOVERY_WEEK_EVERY = 4

export const WEEK_SHARE: Readonly<
  Record<Exclude<WeekKind, 'taper' | 'event'>, number>
> = {
  loading: GROWTH,
  recovery: 0.65,
  peak: 1,
  'after-event': 0.5,
  'b-event': 0.8,
}

/** The training level after a Recovery phase, against the one before the Goal Event. */
export const AFTER_RECOVERY_LEVEL = 0.9

/** Each taper Week's share of the training level, the last being the Goal Event's own Week. */
export const taperShares = (weeks: number): readonly number[] =>
  weeks >= 3 ? [0.8, 0.65, 0.45] : weeks === 2 ? [0.7, 0.5] : [0.55]

export const BUILD_MOST_WEEKS = 8

export const NO_GOAL_EVENT_WEEKS = 12

const MARATHON = 42_000
const HALF_MARATHON = 21_000
const LONG_RIDE = 150_000

/** Taper Weeks, the Goal Event's own Week included. */
export const taperWeeks = (event: GoalEvent): number => {
  if (event.priority !== 'A') return 1
  if (event.sport === 'running')
    return event.distanceMeters >= MARATHON
      ? 3
      : event.distanceMeters >= HALF_MARATHON
        ? 2
        : 1
  return event.distanceMeters >= LONG_RIDE ? 2 : 1
}

/** Recovery Weeks after a Goal Event the season is anchored on. */
export const recoveryWeeks = (event: GoalEvent): number => {
  if (event.priority === 'C') return 0
  return event.sport === 'running' &&
    event.priority === 'A' &&
    event.distanceMeters >= MARATHON
    ? 2
    : 1
}

/** Days without running after a running Goal Event, while the legs recover from the pounding. */
export const runningRestAfter = (event: GoalEvent): number => {
  if (event.sport !== 'running') return 0
  if (event.priority === 'C') return 1
  return event.distanceMeters >= MARATHON
    ? 7
    : event.distanceMeters >= HALF_MARATHON
      ? 4
      : 2
}

/** How much of the training level comes back after this many days of an Interruption. */
export const restartFactor = (days: number): number =>
  days <= 3 ? 0.9 : days <= 7 ? 0.8 : days <= 14 ? 0.7 : days <= 28 ? 0.6 : 0.5

const MEDICAL = ['illness', 'injury', 'surgery'] as const

// Pain that stopped training restarts as an injury does.
export const isMedical = (interruption: Interruption): boolean =>
  (MEDICAL as readonly string[]).includes(interruption.type) ||
  (interruption.type === 'pain' && interruption.restriction === 'no-training')

/** Time off that names Sports Still Possible, so the Athlete keeps training through it, only in those Sports. */
export const stillTrains = (interruption: Interruption): boolean =>
  interruption.restriction === null &&
  interruption.endsOn !== null &&
  (interruption.stillPossible?.length ?? 0) > 0

/** Easy days after an Interruption ends, before hard training comes back. */
export const restartDays = (
  interruption: Interruption,
  length: number
): number => {
  if (isMedical(interruption)) return 7
  // The Athlete kept training through it, so there is nothing to restart from.
  if (stillTrains(interruption)) return 0
  if (interruption.type === 'busy' && interruption.easeBack !== true) return 0
  return length >= 3 ? 3 : 0
}

/** The longest Workout on a day under a Restriction. */
export const RESTRICTED_MOST_MINUTES = 45

/** The longest Workout the day before a Goal Event. */
export const DAY_BEFORE_EVENT_MOST_MINUTES = 40

/** Below this many hours a Week, one hard session at most. */
export const FEW_HOURS = 4

export const hardSessionsWanted = (
  phase: PhaseKind,
  kind: WeekKind,
  hoursPerWeek: number
): number => {
  if (kind === 'after-event') return 0
  if (kind === 'event' || kind === 'recovery' || kind === 'b-event') return 1
  if (phase === 'base') return 1
  return hoursPerWeek < FEW_HOURS ? 1 : 2
}

/** A Week's strength Workout: with weights when the Athlete can get to a gym, otherwise bodyweight, harder from Base to Build, for their Strength Focus. */
export const strengthFor = (
  phase: PhaseKind,
  kind: WeekKind,
  gymAccess: boolean,
  focus: StrengthFocus = 'lower body'
): TemplateName | null => {
  if (kind === 'event' || kind === 'after-event') return null
  const loading = kind === 'loading'
  const full = focus === 'full body'
  if (gymAccess) {
    if (loading && (phase === 'base' || phase === 'build'))
      return full ? 'full-body-endurance' : 'strength-endurance'
    return full ? 'full-body-maintenance' : 'strength-maintenance'
  }
  if (loading && phase === 'base')
    return full ? 'bodyweight-full-body' : 'bodyweight-strength'
  if (loading && phase === 'build')
    return full ? 'bodyweight-full-body-power' : 'bodyweight-power'
  return full ? 'bodyweight-full-body-maintenance' : 'bodyweight-maintenance'
}

const HARD: Readonly<
  Record<
    EnduranceSport,
    Readonly<Record<'base' | 'build', readonly TemplateName[]>>
  >
> = {
  running: { base: ['tempo-run'], build: ['threshold-run', 'vo2max-run'] },
  cycling: {
    base: ['sweet-spot-ride'],
    build: ['threshold-ride', 'vo2max-ride'],
  },
}

/** Hard templates for a Sport, most important first; Peak and Taper turn specific to the Goal Event. */
export const hardTemplatesOf = (
  sport: EnduranceSport,
  phase: PhaseKind,
  anchor: GoalEvent | null
): readonly TemplateName[] => {
  if (phase === 'base') return HARD[sport].base
  const specific =
    (phase === 'peak' || phase === 'taper') &&
    anchor !== null &&
    anchor.sport === sport
  if (!specific) return HARD[sport].build
  if (sport === 'running')
    return anchor.distanceMeters >= HALF_MARATHON
      ? ['race-pace-run', 'threshold-run']
      : ['vo2max-run', 'threshold-run']
  return anchor.distanceMeters >= LONG_RIDE / 1.25
    ? ['threshold-ride', 'sweet-spot-ride']
    : ['vo2max-ride', 'threshold-ride']
}

/** The other Sport's share of the endurance minutes when the Athlete does both: more when it has a Goal Event of its own. */
export const OTHER_SHARE_WITH_EVENT = 0.4
export const OTHER_SHARE_WITHOUT_EVENT = 0.25

/** A long session's share of the Week's minutes in its Sport; a runner on little time needs a bigger share to reach the distance. */
export const longShare = (
  sport: EnduranceSport,
  sportMinutes: number
): number => (sport === 'cycling' ? 0.4 : sportMinutes < 300 ? 0.4 : 0.3)

/** At most this share of a Week's target Training Load comes from hard sessions, so most of it stays easy. */
export const HARD_MOST_LOAD_SHARE = 0.4

export const LONG_LEAST_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 50,
  cycling: 90,
}

/** The other Sport gets a long session only once it has this many minutes in the Week. */
export const OTHER_LONG_FROM_MINUTES = 150

export const longMostMinutes = (
  sport: EnduranceSport,
  anchor: GoalEvent | null
): number => {
  const towards = anchor !== null && anchor.sport === sport
  if (sport === 'running') {
    if (!towards) return 75
    return anchor.distanceMeters >= MARATHON
      ? 180
      : anchor.distanceMeters >= HALF_MARATHON
        ? 120
        : 90
  }
  if (!towards) return 150
  return anchor.distanceMeters >= LONG_RIDE ? 330 : 210
}

export const EASY_LEAST_MINUTES = 30

export const EASY_AIM_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 45,
  cycling: 60,
}

export const EASY_MOST_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 75,
  cycling: 120,
}
