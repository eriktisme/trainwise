import { checkChange, checkPlan } from './check'
import { type Day, dayNumber } from './days'
import type { EnduranceSport, PlanInput, ThresholdsInput } from './inputs'
import { BANDS, loadOf } from './intensity'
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
import { type IntervalShape, TEMPLATES } from './templates'
import { targetsFor } from './targets'
import {
  likelyThresholds,
  MEASURE_OF,
  THRESHOLD_WINDOW_DAYS,
  type ThresholdMeasure,
  thresholdsConfirmed,
} from './thresholds'

/** A Sport's test is offered at most once in this many days, a declined one included. */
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

/** A Threshold gone stale: set more than THRESHOLD_WINDOW_DAYS ago, or on a day the Provider does not say. */
export interface StaleThreshold {
  readonly sport: EnduranceSport
  readonly measure: ThresholdMeasure
  /** How many days ago it was set; null when the Provider does not say. */
  readonly days: number | null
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
  readonly reasons: readonly Reason[]
}

const within = (day: Day, today: Day, days: number) =>
  day !== '' && dayNumber(today) - dayNumber(day) < days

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
    if (value === null || value <= 0) return []
    if (held.setOn !== null && within(held.setOn, today, THRESHOLD_WINDOW_DAYS))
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
          held.setOn === null ? null : dayNumber(today) - dayNumber(held.setOn),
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

const withWorkout = (
  plan: SeasonPlan,
  before: Workout,
  after: Workout
): SeasonPlan => ({
  ...plan,
  phases: plan.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) =>
      week.workouts.includes(before)
        ? {
            ...week,
            trainingLoad:
              week.trainingLoad -
              (before.kind === 'goal-event' ? 0 : before.trainingLoad) +
              (after.kind === 'goal-event' ? 0 : after.trainingLoad),
            minutes:
              week.minutes -
              (before.kind === 'goal-event' ? 0 : before.minutes) +
              (after.kind === 'goal-event' ? 0 : after.minutes),
            workouts: week.workouts.map((each) =>
              each === before ? after : each
            ),
          }
        : week
    ),
  })),
})

/** The test in place of the first hard session of the Sport within TEST_WITHIN_DAYS that breaks no rule; null when none does. */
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
  for (const before of candidates) {
    if (!freeThrough(before.date)) return null
    const after = thresholdTestOf(input, before, stale.sport, why)
    const changed = withWorkout(plan, before, after)
    if (
      checkChange(input, plan, changed).length === 0 &&
      !checkPlan(input, changed).some(({ date }) => date === after.date)
    )
      return {
        sport: stale.sport,
        before,
        after,
        reasons: [reason('threshold-test', { ...why.params, on: before.date })],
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
