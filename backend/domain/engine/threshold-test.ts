import { buildBackGradually } from './build-back'
import { checkChange, checkPlan, type Violation } from './check'
import { type Day, dayNumber } from './days'
import type { EnduranceSport, PlanInput, ThresholdsInput } from './inputs'
import { BANDS, loadOf } from './intensity'
import { type OptionChange, withChanges } from './options'
import { DAY_CODES, withPain } from './pain'
import {
  type EnduranceWorkout,
  type IntervalSet,
  type Reason,
  reason,
  type SeasonPlan,
  type Step,
  type Targets,
  type Workout,
} from './plan'
import type { Judgement } from './readiness'
import { EASY_LEAST_MINUTES } from './rules'
import { type IntervalShape, TEMPLATES } from './templates'
import { targetsFor } from './targets'
import {
  likelyThresholds,
  MEASURE_OF,
  THRESHOLD_WINDOW_DAYS,
  type ThresholdMeasure,
  thresholdsConfirmed,
} from './thresholds'

/** A Sport's test is offered at most once in this many days, a declined one included: the six weeks THRESHOLD_WINDOW_DAYS looks back, to revisit with the owner's first season. */
export const TEST_EVERY_DAYS = 42
/** How far ahead a test may take a hard session's place, so the offer is about the coming days. */
export const TEST_WITHIN_DAYS = 14

/** The Workout Template of each Sport's Threshold Test. */
export const TEST_TEMPLATES = {
  running: 'threshold-test-run',
  cycling: 'threshold-test-ride',
} as const satisfies Record<EnduranceSport, keyof typeof TEMPLATES>

export const isThresholdTest = (workout: Workout): boolean =>
  workout.kind === 'hard' &&
  (Object.values(TEST_TEMPLATES) as readonly string[]).includes(
    workout.template
  )

/** A Threshold to test: set more than THRESHOLD_WINDOW_DAYS ago, on a day the Provider does not say, or a threshold power never set. */
export interface StaleThreshold {
  readonly sport: EnduranceSport
  readonly measure: ThresholdMeasure
  /** How many days ago it was set; null when the Provider does not say. */
  readonly days: number | null
  /** The Athlete has none yet, though their rides have power. */
  readonly held?: 'none'
}

export interface ThresholdTestAsk {
  /** The Thresholds and the measured Activities of the last six weeks, as a moved Threshold is spotted from them. */
  readonly thresholds: ThresholdsInput
  /** Today's Readiness; null when it is not judged. */
  readonly readiness: Judgement | null
  /** Each Threshold Proposal the Athlete answered: its Sport and the day of its newest evidence. */
  readonly answered: readonly {
    readonly sport: string
    readonly evidenceThrough: Day
  }[]
  /** The day each earlier offer of a test was made, by Sport, answered or not. */
  readonly offered: readonly {
    readonly sport: EnduranceSport
    readonly on: Day
  }[]
}

/** A test offered: the hard session it takes the place of, the test, and why. */
export interface ThresholdTestOffer {
  readonly sport: EnduranceSport
  readonly before: Workout
  readonly after: EnduranceWorkout
  /** The Week's easy sessions shortened to make room for it, each as it was and as it becomes. */
  readonly room: readonly OptionChange[]
  readonly reasons: readonly Reason[]
}

const within = (day: Day, today: Day, days: number) =>
  day !== '' && dayNumber(today) - dayNumber(day) < days

// One ride with power shows a power meter, and without a threshold heart rate no test could show it was hard.
const couldTestFirst = (
  { today, activities }: ThresholdsInput,
  held: ThresholdsInput['thresholds'][number]
): boolean =>
  MEASURE_OF[held.sport] === 'power' &&
  held.thresholdHeartRate !== null &&
  activities.some(
    ({ sport, on, best20MinutePower }) =>
      sport === held.sport &&
      (best20MinutePower ?? 0) > 0 &&
      on <= today &&
      within(on, today, THRESHOLD_WINDOW_DAYS)
  )

export const staleThresholds = ({
  thresholds,
  answered,
}: Pick<ThresholdTestAsk, 'thresholds' | 'answered'>): StaleThreshold[] => {
  const { today } = thresholds
  const shown = new Set([
    ...likelyThresholds(thresholds).map(({ sport }) => sport),
    ...thresholdsConfirmed(thresholds).map(({ sport }) => sport),
  ])
  return thresholds.thresholds.flatMap((held): StaleThreshold[] => {
    const measure = MEASURE_OF[held.sport]
    const value = measure === 'power' ? held.thresholdPower : held.thresholdPace
    const missing = value === null
    if (missing ? !couldTestFirst(thresholds, held) : value <= 0) return []
    if (
      !missing &&
      held.setOn !== null &&
      within(held.setOn, today, THRESHOLD_WINDOW_DAYS)
    )
      return []
    if (
      shown.has(held.sport) ||
      answered.some(
        ({ sport, evidenceThrough }) =>
          sport === held.sport &&
          within(evidenceThrough, today, THRESHOLD_WINDOW_DAYS)
      )
    )
      return []
    return [
      {
        sport: held.sport,
        measure,
        days:
          missing || held.setOn === null
            ? null
            : dayNumber(today) - dayNumber(held.setOn),
        ...(missing ? { held: 'none' as const } : {}),
      },
    ]
  })
}

const NO_TARGETS: Targets = {
  power: null,
  pace: null,
  heartRate: null,
  zone: null,
}

/** The Threshold Test of a Sport on the day of `from`, keeping why it is on that day. */
export const thresholdTestOf = (
  input: PlanInput,
  from: Workout,
  sport: EnduranceSport,
  why: Reason
): EnduranceWorkout => {
  const template = TEST_TEMPLATES[sport]
  const shape = TEMPLATES[template].shape as IntervalShape
  const easy = targetsFor(
    sport,
    'endurance',
    input.thresholds.find((each) => each.sport === sport)
  )
  const step = (kind: Step['kind'], minutes: number): Step => ({
    kind,
    minutes,
    intensity: 'endurance',
    targets: easy,
  })
  const [repeats] = shape.repeats
  const [workMinutes] = shape.workMinutes
  // Paced by how hard the Athlete can hold, never by the stale Threshold it measures.
  const main: IntervalSet = {
    repeats,
    work: {
      kind: 'work',
      minutes: workMinutes,
      intensity: shape.work,
      targets: NO_TARGETS,
    },
    recovery: null,
  }
  const easyMinutes = shape.warmUpMinutes + shape.coolDownMinutes
  return {
    kind: 'hard',
    date: from.date,
    sport,
    template,
    minutes: easyMinutes + repeats * workMinutes,
    trainingLoad: Math.round(
      loadOf(easyMinutes, BANDS.endurance.factor) +
        loadOf(repeats * workMinutes, BANDS[shape.work].factor)
    ),
    warmUp: step('warm-up', shape.warmUpMinutes),
    main,
    coolDown: step('cool-down', shape.coolDownMinutes),
    reasons: [...from.reasons.filter(({ code }) => DAY_CODES.has(code)), why],
  }
}

/** A test takes this many minutes at a time off an easy session to make room for it. */
export const ROOM_STEP_MINUTES = 5

// Five minutes off an easy session, never below the shortest easy one, so the test fits the Week's hours and load limit.
const trimmedForTest = (
  workout: Workout,
  from: number,
  on: Day
): EnduranceWorkout | null => {
  if (workout.kind !== 'easy' || 'repeats' in workout.main) return null
  const minutes = workout.minutes - ROOM_STEP_MINUTES
  if (minutes < EASY_LEAST_MINUTES) return null
  return {
    ...workout,
    minutes,
    trainingLoad: Math.round(
      loadOf(minutes, BANDS[workout.main.intensity].factor)
    ),
    main: { ...workout.main, minutes },
    reasons: [
      ...workout.reasons.filter(
        ({ code }) => code !== 'week-load' && code !== 'room-for-test'
      ),
      reason('room-for-test', { from, on }),
    ],
  }
}

// Only a Week's hours or load limit, which shorter easy sessions can bring back under.
const roomCanFix = (violations: readonly Violation[], weekStartsOn: Day) =>
  violations.every(
    ({ code, date }) =>
      (code === 'hours' || code === 'load-limit') && date === weekStartsOn
  )

/** The test in place of the first hard session of the Sport within TEST_WITHIN_DAYS that breaks no rule, its Week's later easy sessions shortened to make room when its hours or load limit need it; null when none fits. */
export const placeThresholdTest = (
  input: PlanInput,
  plan: SeasonPlan,
  stale: StaleThreshold,
  today: Day
): ThresholdTestOffer | null => {
  const first = dayNumber(today)
  const restricted = withPain(input).interruptions.filter(
    ({ restriction }) => restriction !== null
  )
  const freeThrough = (day: Day) =>
    !restricted.some(
      ({ startsOn, endsOn }) =>
        dayNumber(startsOn) <= dayNumber(day) &&
        (endsOn === null || dayNumber(endsOn) >= first)
    )
  const why = reason('threshold-test', {
    sport: stale.sport,
    measure: stale.measure,
    ...(stale.days === null ? {} : { days: stale.days }),
    ...(stale.held === undefined ? {} : { held: stale.held }),
  })
  const candidates = plan.phases
    .filter(({ kind }) => kind === 'base' || kind === 'build')
    .flatMap(({ weeks }) => weeks)
    .filter(
      ({ workouts }) => !workouts.some(({ kind }) => kind === 'goal-event')
    )
    .flatMap(({ workouts }) => workouts)
    .filter(
      (workout) =>
        workout.kind === 'hard' &&
        workout.sport === stale.sport &&
        !isThresholdTest(workout) &&
        dayNumber(workout.date) > first &&
        dayNumber(workout.date) <= first + TEST_WITHIN_DAYS
    )
    .toSorted((a, b) => dayNumber(a.date) - dayNumber(b.date))
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  for (const before of candidates) {
    if (!freeThrough(before.date)) return null
    const after = thresholdTestOf(input, before, stale.sport, why)
    const week = weeks.find(({ workouts }) => workouts.includes(before))
    if (week === undefined) continue
    const room = new Map<Workout, EnduranceWorkout>()
    for (;;) {
      const changes: OptionChange[] = [
        { from: before, to: after },
        ...[...room].map(([from, to]) => ({ from, to })),
      ]
      const changed = withChanges(plan, changes)
      // Checked as `draftProposal` will draft it, with the later Weeks trimmed to build back.
      const trims = buildBackGradually(input, plan, changed)
      const drafted =
        trims.length === 0 ? changed : withChanges(plan, [...changes, ...trims])
      const broken = checkChange(input, plan, drafted)
      if (
        broken.length === 0 &&
        !checkPlan(input, drafted).some(({ date }) => date === after.date)
      )
        return {
          sport: stale.sport,
          before,
          after,
          room: changes.slice(1),
          reasons: [
            reason('threshold-test', { ...why.params, on: before.date }),
          ],
        }
      if (!roomCanFix(broken, week.startsOn)) break
      // The Sport's own easy sessions first, then the longest, then the earliest.
      const next = week.workouts
        .filter((w) => w !== before && dayNumber(w.date) > first)
        .flatMap((w) => {
          const at = room.get(w) ?? w
          const to = trimmedForTest(
            at,
            w.kind === 'goal-event' ? 0 : w.minutes,
            before.date
          )
          return to === null ? [] : [{ w, at: to, sport: to.sport }]
        })
        .toSorted(
          (a, b) =>
            Number(a.sport !== stale.sport) - Number(b.sport !== stale.sport) ||
            b.at.minutes - a.at.minutes ||
            dayNumber(a.w.date) - dayNumber(b.w.date)
        )[0]
      if (next === undefined) break
      room.set(next.w, next.at)
    }
  }
  return null
}

export const thresholdTests = (
  input: PlanInput,
  plan: SeasonPlan,
  ask: ThresholdTestAsk
): ThresholdTestOffer[] => {
  const { today } = ask.thresholds
  if (ask.readiness === 'go-easier' || ask.readiness === 'easy-only') return []
  return staleThresholds(ask).flatMap((stale) => {
    if (
      ask.offered.some(
        ({ sport, on }) =>
          sport === stale.sport && within(on, today, TEST_EVERY_DAYS)
      )
    )
      return []
    const offer = placeThresholdTest(input, plan, stale, today)
    return offer === null ? [] : [offer]
  })
}
