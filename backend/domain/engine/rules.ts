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
 * Every number the engine decides with, in one place, each with its coaching
 * basis, whose sources the README lists; one that names no source is our own choice.
 * A change here changes plans, so it bumps the version.
 */

/**
 * No Week holds more than this times the busiest of the four Weeks before it.
 * Our own cautious choice and not a finding: a review of 36 studies calls the
 * evidence on weekly progression conflicting (Fredette and others, 2022,
 * abstract only). In novices Nielsen and others (2014) found no clear rise in
 * injuries overall, only a hint of more of some kinds past 30% in two weeks.
 * The newer evidence points at the single run, which `RUN_GROWTH_PERCENT` limits.
 */
export const RAMP_CAP = 1.1
export const RAMP_WINDOW_WEEKS = 4

/**
 * No run is planned more than this much longer than the longest one of the 30
 * days before it. In Frandsen and others' cohort of 5,205 runners (2025) a
 * longer one went with more overuse injuries, while week to week growth did
 * not: one observational cohort, so a caution and not proof. They counted distance; at one easy pace minutes give the same share.
 */
export const RUN_GROWTH_PERCENT = 10
export const RUN_WINDOW_DAYS = 30

/** What a loading Week aims for over the last one, kept under the cap so rounding never meets it. */
export const GROWTH = 1.07

/** Any Week may hold two hours of easy training, so a restart from nothing is never stuck at zero. */
export const FLOOR_LOAD = Math.round(120 * ENDURANCE_LOAD_PER_MINUTE)

/** While time off leaves only some Sports, any one may still hold an hour of easy training, so a Sport the Athlete barely did lately is never stuck at zero. */
export const SPORT_FLOOR_LOAD = Math.round(60 * ENDURANCE_LOAD_PER_MINUTE)

/** Three loading Weeks, then one recovery Week, the most common pattern in periodisation (Bompa and Haff). */
export const RECOVERY_WEEK_EVERY = 4

export const WEEK_SHARE: Readonly<
  Record<Exclude<WeekKind, 'taper' | 'event'>, number>
> = {
  loading: GROWTH,
  recovery: 0.65,
  peak: 1,
  // Our choice.
  'after-event': 0.5,
  // Our choice, for a B race as Friel's race priorities weigh one.
  'b-event': 0.8,
}

/** The training level after a Recovery phase, against the one before the Goal Event: our choice. */
export const AFTER_RECOVERY_LEVEL = 0.9

/**
 * Each taper Week's share of the training level, the last being the Goal
 * Event's own Week: volume falls while the hard sessions stay. A taper of
 * about two weeks that cut volume by 41 to 60% and kept intensity and
 * frequency did best in Bosquet and others' meta-analysis (2007); see Mujika
 * and Padilla (2003) too.
 */
export const taperShares = (weeks: number): readonly number[] =>
  weeks >= 3 ? [0.8, 0.65, 0.45] : weeks === 2 ? [0.7, 0.5] : [0.55]

/** Build and Peak are the specific phase after a general one (Bompa and Haff), so Base takes the Weeks left over. */
export const BUILD_MOST_WEEKS = 8

/** Weeks of Base without a Goal Event, Bompa and Haff's general preparation; the length is our choice. */
export const NO_GOAL_EVENT_WEEKS = 12

const MARATHON = 42_000
export const HALF_MARATHON = 21_000
const LONG_RIDE = 150_000

/** Taper Weeks, the Goal Event's own Week included: three for a marathon (Pfitzinger and Douglas), and shorter for shorter events by our choice, within Bosquet and others (2007). */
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

/** Recovery Weeks after a Goal Event the season is anchored on: two after a marathon (Pfitzinger and Douglas), the rest our choice. */
export const recoveryWeeks = (event: GoalEvent): number => {
  if (event.priority === 'C') return 0
  return event.sport === 'running' &&
    event.priority === 'A' &&
    event.distanceMeters >= MARATHON
    ? 2
    : 1
}

/** Days without running after a running Goal Event, while the legs recover from the pounding. Easy cross-training in the first week after a marathon is common coaching practice; the exact days are our choice. */
export const runningRestAfter = (event: GoalEvent): number => {
  if (event.sport !== 'running') return 0
  if (event.priority === 'C') return 1
  return event.distanceMeters >= MARATHON
    ? 7
    : event.distanceMeters >= HALF_MARATHON
      ? 4
      : 2
}

/** How much of the training level comes back after this many days of an Interruption: our own conservative choice, since PRODUCT.md asks for a progressive return and no single source sets one. */
export const restartFactor = (days: number): number =>
  days <= 3 ? 0.9 : days <= 7 ? 0.8 : days <= 14 ? 0.7 : days <= 28 ? 0.6 : 0.5

/** Time off of this many days, first and last included, comes back in steps instead of by `restartFactor`. */
export const RETURN_DAYS = [6, 28] as const

/**
 * How much of the training before time off each step of the return holds,
 * after Daniels' Running Formula, a coach's rule and not a trial. Its steps
 * share the length of the time off; that they each last all of it after an
 * illness, injury or surgery, and hold for cycling too, is our own caution.
 */
export const RETURN_SHARES = [0.5, 0.75] as const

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

/** Easy days after an Interruption ends, before hard training comes back: our own conservative choice, as no single source sets them. */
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

/** The longest Workout the day before a Goal Event: our choice, after Pfitzinger and Douglas's race weeks. */
export const DAY_BEFORE_EVENT_MOST_MINUTES = 40

/** Below this many hours a Week, one hard session at most. */
export const FEW_HOURS = 4

/**
 * Hard sessions a Week, both Sports together: one or two in five to eight,
 * near the 80 to 20 split of easy to hard that Seiler and Kjerland (2006)
 * found in well-trained endurance athletes, which Stöggl and Sperlich (2014)
 * and Kenneally and others (2018) support.
 */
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

/** A Week's strength Workout: with weights when the Athlete can get to a gym, otherwise bodyweight, harder from Base to Build, for their Strength Focus. `jumps` lets Build's hold a jump: at the gym in the split squat's place, which a full-body session has none of. */
export const strengthFor = (
  phase: PhaseKind,
  kind: WeekKind,
  gymAccess: boolean,
  focus: StrengthFocus = 'lower body',
  jumps = false
): TemplateName | null => {
  if (kind === 'event' || kind === 'after-event') return null
  const loading = kind === 'loading'
  const full = focus === 'full body'
  if (gymAccess) {
    if (loading && phase === 'build' && jumps && !full) return 'strength-power'
    if (loading && (phase === 'base' || phase === 'build'))
      return full ? 'full-body-endurance' : 'strength-endurance'
    return full ? 'full-body-maintenance' : 'strength-maintenance'
  }
  if (loading && (phase === 'base' || (phase === 'build' && !jumps)))
    return full ? 'bodyweight-full-body' : 'bodyweight-strength'
  if (loading && phase === 'build')
    return full ? 'bodyweight-full-body-power' : 'bodyweight-power'
  return full ? 'bodyweight-full-body-maintenance' : 'bodyweight-maintenance'
}

// Base is pyramidal, with tempo and sweet spot (Kenneally and others, 2018), and Build polarised, with threshold and VO2max.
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

/** The other Sport's share of the endurance minutes when the Athlete does both: more when it has a Goal Event of its own, and enough to keep aerobic fitness when not, as PRODUCT.md section 4.2 has it. */
export const OTHER_SHARE_WITH_EVENT = 0.4
export const OTHER_SHARE_WITHOUT_EVENT = 0.25

/** A long session's share of the Week's minutes in its Sport: Daniels keeps a long run near 25 to 30% at higher mileage, and a runner on little time needs a bigger share to reach the distance, as beginner half-marathon plans of 40% and more give. */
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

/** How long a long session may grow towards its Goal Event (Pfitzinger and Douglas; Coggan and Allen). */
export const longMostMinutes = (
  sport: EnduranceSport,
  anchor: GoalEvent | null
): number => {
  const towards = anchor !== null && anchor.sport === sport
  if (sport === 'running') {
    if (!towards) return 75
    return anchor.distanceMeters >= MARATHON
      ? LONG_RUN_MOST_MINUTES
      : anchor.distanceMeters >= HALF_MARATHON
        ? 120
        : 90
  }
  if (!towards) return 150
  return anchor.distanceMeters >= LONG_RIDE ? LONG_RIDE_MOST_MINUTES : 210
}

/** A longest recent session below this share of what the Goal Event needs is a gap, and the long run towards an A half marathon or marathon grows to it by Peak. */
export const LONG_ENOUGH_SHARE = 0.75

/** How much longer the long run gets from one loading Week to the next as it grows towards Peak: our choice, inside the 10% of `RUN_GROWTH_PERCENT` from 50 minutes on. */
export const LONG_RUN_STEP_MINUTES = 5

/** Growing towards an A half marathon or marathon never takes the long run past this share of the Week's running. */
export const GROWN_LONG_RUN_MOST_SHARE = 0.5

/** How much longer the long ride gets from one loading Week to the next towards a Goal Event of its own: our choice, since no study was found on it. */
export const LONG_RIDE_STEP_MINUTES = 15

/** The longest long run planned for anyone, however long the Athlete runs already. */
export const LONG_RUN_MOST_MINUTES = 180

/** The longest long ride planned for anyone, however long the Athlete rides already. */
export const LONG_RIDE_MOST_MINUTES = 330

export const EASY_LEAST_MINUTES = 30

export const EASY_AIM_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 45,
  cycling: 60,
}

export const EASY_MOST_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 75,
  cycling: 120,
}
