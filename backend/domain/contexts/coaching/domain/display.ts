import {
  type Clock,
  clockFor,
  formatChange,
  formatCount,
  formatDistance,
  formatDuration,
  formatHeartRate,
  formatHeartRateRange,
  formatLongDay,
  formatPace,
  formatPaceRange,
  formatPartValue,
  formatPower,
  formatPowerRange,
  formatRaceRange,
  formatRaceTime,
  formatUsualRange,
  fuellingCount,
  type FuellingStep,
  fuellingWords,
  type MeasuredPart,
  MINUS,
} from '@repo/contracts'

import type { Help, Judged, LimiterJudgement } from '@/domain/engine'

/*
 * Each measure and day a Coach tool returns, with its unit and `display`,
 * the words the app shows for it, from the app's own formatter. The Coach
 * quotes `display` as it is, so it never converts a number itself and its
 * words match the athlete's screens.
 */

const NO_BREAK_SPACE = String.fromCodePoint(0xa0)
const WORD_JOINER = String.fromCodePoint(0x2060)

// The app's words as plain text, its no-break marks as spaces and its minus sign as a hyphen, the way a model writes them back.
const plain = (words: string): string =>
  words
    .replaceAll(NO_BREAK_SPACE, ' ')
    .replaceAll(WORD_JOINER, '')
    .replaceAll(MINUS, '-')

/** Whether a Workout is done, missed, still planned from today on, or before today with no Activity and not yet marked missed. */
export type WorkoutStatus = 'done' | 'missed' | 'planned' | 'no-activity'

export const workoutStatus = (
  { done, missed }: { readonly done: boolean; readonly missed: boolean },
  date: string,
  today: string
): WorkoutStatus =>
  done ? 'done' : missed ? 'missed' : date >= today ? 'planned' : 'no-activity'

export type Unit =
  | 'minutes'
  | 'seconds'
  | 'metres'
  | 'seconds per km'
  | 'watts'
  | 'beats per minute'
  | 'milliseconds'
  | 'kilograms'
  | 'Training Load'

/** One measure: its value in its unit, and the words the app shows for it. */
export interface Measure {
  readonly value: number
  readonly unit: Unit
  readonly display: string
}

/** A planned band, `low` to `high` in its unit, and the words the app shows for it. */
export interface Band {
  readonly low: number
  readonly high: number
  readonly unit: Unit
  readonly display: string
}

/** A day as YYYY-MM-DD, which the tools take, and its weekday and date in words. */
export interface ShownDay {
  readonly date: string
  readonly display: string
}

const measure = (value: number, unit: Unit, words: string): Measure => ({
  value,
  unit,
  display: plain(words),
})

export const minutes = (value: number): Measure =>
  measure(value, 'minutes', formatDuration(value * 60))

export const seconds = (value: number): Measure =>
  measure(value, 'seconds', formatDuration(value))

export const metres = (value: number): Measure =>
  measure(value, 'metres', formatDistance(value))

export const trainingLoad = (value: number): Measure =>
  measure(value, 'Training Load', formatCount(value))

/** A planned Workout's or Week's load, which the app writes rounded and with no thousands comma, such as load 1037. */
export const plannedLoad = (value: number): Measure =>
  measure(value, 'Training Load', String(Math.round(value)))

export const heartRate = (value: number): Measure =>
  measure(value, 'beats per minute', formatHeartRate(value))

export const power = (value: number): Measure =>
  measure(value, 'watts', formatPower(value))

export const pace = (value: number): Measure =>
  measure(value, 'seconds per km', formatPace(value))

export const kilograms = (value: number): Measure =>
  measure(value, 'kilograms', `${value} kg`)

interface Range {
  readonly low: number
  readonly high: number
}

/** A pace band, `low` the fastest, in seconds per km. */
export const paceBand = ({ low, high }: Range): Band => ({
  low,
  high,
  unit: 'seconds per km',
  display: plain(formatPaceRange(low, high)),
})

export const powerBand = ({ low, high }: Range): Band => ({
  low,
  high,
  unit: 'watts',
  display: plain(formatPowerRange(low, high)),
})

export const heartRateBand = ({ low, high }: Range): Band => ({
  low,
  high,
  unit: 'beats per minute',
  display: plain(formatHeartRateRange(low, high)),
})

// A YYYY-MM-DD day at midnight wherever this runs, which is all the app's formatter reads of it.
const dateOf = (day: string): Date => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

/** "Tuesday 9 December", and the year too when it is not today's year. */
export const shownDay = (day: string, today: string): ShownDay => ({
  date: day,
  display: plain(formatLongDay(dateOf(day), dateOf(today))),
})

/** Fitness, Fatigue and Form as the app shows them: whole numbers, Form the shown Fitness minus the shown Fatigue, so the three add up. */
export const condition = ({
  fitness,
  fatigue,
}: {
  readonly fitness: number
  readonly fatigue: number
}) => ({
  fitness: measure(fitness, 'Training Load', formatCount(fitness)),
  fatigue: measure(fatigue, 'Training Load', formatCount(fatigue)),
  form: measure(
    Math.round(fitness) - Math.round(fatigue),
    'Training Load',
    formatChange(Math.round(fitness) - Math.round(fatigue))
  ),
})

const PART_UNITS: Readonly<Record<MeasuredPart, Unit>> = {
  sleep: 'seconds',
  'resting-heart-rate': 'beats per minute',
  hrv: 'milliseconds',
  form: 'Training Load',
}

const isMeasured = (part: string): part is MeasuredPart => part in PART_UNITS

/** A part of Readiness's value as the app shows it, or null for a Check-in's answer, which has none. */
export const partValue = (part: string, value: number): Measure | null =>
  isMeasured(part)
    ? measure(value, PART_UNITS[part], formatPartValue(part, value))
    : null

/** A part's usual range as the app shows it. */
export const usualRange = (part: string, range: Range): Band | null =>
  isMeasured(part)
    ? {
        ...range,
        unit: PART_UNITS[part],
        display: plain(formatUsualRange(part, range.low, range.high)),
      }
    : null

interface ResultRange {
  readonly fastestSeconds: number
  readonly likelySeconds: number
  readonly slowestSeconds: number
}

/** The one clock a Forecast's times are written in, as the app picks it from its ranges and time Targets, so no two of them read differently. */
export const raceClockOf = (times: readonly number[]): Clock =>
  times.length === 0 ? { hours: false, seconds: false } : clockFor(times)

/** A Forecast's range of times, and its likely time, as the app shows them. */
export const raceRange = (
  { fastestSeconds, likelySeconds, slowestSeconds }: ResultRange,
  clock: Clock
) => ({
  fastestSeconds,
  likelySeconds,
  slowestSeconds,
  display: plain(formatRaceRange(fastestSeconds, slowestSeconds, clock)),
  likely: plain(formatRaceTime(likelySeconds, clock)),
})

/** When an Activity started, as one phrase, such as Monday 7 December at 18:28, so its clock time is only ever quoted whole. */
export const startedShown = (
  day: string,
  time: string,
  today: string
): ShownDay => {
  const shown = shownDay(day, today)
  return { date: shown.date, display: `${shown.display} at ${time}` }
}

/** A Forecast's last `weeks` of history, in a clock of its own from every week of it, as the app's history table writes it. */
export const historyShown = (
  history: readonly {
    readonly weekOf: string
    readonly confidence: string
    readonly onTheDay: ResultRange | null
  }[],
  today: string,
  weeks: number
) => {
  const clock = raceClockOf(
    history.flatMap(({ onTheDay }) =>
      onTheDay === null
        ? []
        : [onTheDay.fastestSeconds, onTheDay.slowestSeconds]
    )
  )
  return history.slice(-weeks).map(({ weekOf, confidence, onTheDay }) => ({
    weekOf: shownDay(weekOf, today),
    confidence,
    onTheDay: onTheDay === null ? null : raceRange(onTheDay, clock),
  }))
}

/** A race time, such as a Target's, as the app shows it. */
export const raceTime = (value: number, clock: Clock): Measure =>
  measure(value, 'seconds', formatRaceTime(value, clock))

// What a Workout is, as far as showing it goes; the engine's own types fit it.
interface ShownStep {
  readonly kind: string
  readonly minutes: number
  readonly intensity: string
  readonly targets: {
    readonly power: Range | null
    readonly pace: Range | null
    readonly heartRate: Range | null
    readonly zone: unknown
  }
}

interface ShownExercise {
  readonly exercise: string
  readonly name: string
  readonly sets: readonly {
    readonly reps: number | null
    readonly seconds: number | null
  }[]
  readonly eachSide: boolean
  readonly restSeconds: number
  readonly weight:
    | { readonly kind: 'kilograms'; readonly kilograms: number }
    | { readonly kind: 'reps-in-reserve'; readonly reps: number }
    | null
}

type ShownWorkout = { readonly date: string; readonly reasons: unknown } & (
  | {
      readonly kind: 'easy' | 'long' | 'hard'
      readonly sport: string
      readonly template: string
      readonly minutes: number
      readonly trainingLoad: number
      readonly warmUp: ShownStep | null
      readonly main:
        | ShownStep
        | {
            readonly repeats: number
            readonly work: ShownStep
            readonly recovery: ShownStep | null
          }
      readonly coolDown: ShownStep | null
    }
  | {
      readonly kind: 'strength'
      readonly sport: string
      readonly template: string
      readonly minutes: number
      readonly trainingLoad: number
      readonly exercises: readonly ShownExercise[] | readonly string[]
    }
  | {
      readonly kind: 'mobility'
      readonly sport: string
      readonly template: string
      readonly minutes: number
      readonly trainingLoad: number
      readonly exercises: readonly ShownExercise[]
    }
  | {
      readonly kind: 'goal-event'
      readonly sport: string
      readonly goalEventId: string
    }
)

const step = (each: ShownStep) => ({
  kind: each.kind,
  minutes: minutes(each.minutes),
  intensity: each.intensity,
  targets: {
    pace: each.targets.pace === null ? null : paceBand(each.targets.pace),
    power: each.targets.power === null ? null : powerBand(each.targets.power),
    heartRate:
      each.targets.heartRate === null
        ? null
        : heartRateBand(each.targets.heartRate),
    zone: each.targets.zone,
  },
})

// As the app words a rest: whole minutes in minutes, else seconds, and none after the last of a circuit.
const restOf = (value: number): Measure | null =>
  value <= 0
    ? null
    : measure(
        value,
        'seconds',
        value % 60 === 0 ? `${value / 60} min` : `${value} s`
      )

const exercise = (each: ShownExercise | string) =>
  typeof each === 'string'
    ? each
    : {
        exercise: each.exercise,
        name: each.name,
        sets: each.sets.map(({ reps, seconds: held }) =>
          held === null
            ? { reps }
            : { hold: measure(held, 'seconds', `${held} s`) }
        ),
        eachSide: each.eachSide,
        rest: restOf(each.restSeconds),
        weight:
          each.weight?.kind === 'kilograms'
            ? { kind: 'kilograms', kilograms: kilograms(each.weight.kilograms) }
            : each.weight,
      }

/** A Workout in full, each measure with its unit and the app's words, and its day with its weekday. */
export const workoutShown = (workout: ShownWorkout, today: string) => {
  const date = shownDay(workout.date, today)
  if (workout.kind === 'goal-event')
    return {
      date,
      sport: workout.sport,
      kind: workout.kind,
      goalEventId: workout.goalEventId,
      reasons: workout.reasons,
    }
  const sized = {
    date,
    sport: workout.sport,
    kind: workout.kind,
    template: workout.template,
    minutes: minutes(workout.minutes),
    trainingLoad: plannedLoad(workout.trainingLoad),
  }
  if (workout.kind === 'strength' || workout.kind === 'mobility')
    return {
      ...sized,
      exercises: workout.exercises.map(exercise),
      reasons: workout.reasons,
    }
  return {
    ...sized,
    warmUp: workout.warmUp === null ? null : step(workout.warmUp),
    main:
      'repeats' in workout.main
        ? {
            repeats: workout.main.repeats,
            work: step(workout.main.work),
            recovery:
              workout.main.recovery === null
                ? null
                : step(workout.main.recovery),
          }
        : step(workout.main),
    coolDown: workout.coolDown === null ? null : step(workout.coolDown),
    reasons: workout.reasons,
  }
}

/** A Workout's fuelling in the app's words, before, during and after, the count to take first, so the Coach says what the athlete reads. */
export const fuellingShown = (steps: readonly FuellingStep[]) =>
  steps.flatMap((fuelling) => {
    const words = fuellingWords(fuelling)
    const count = fuellingCount(fuelling)
    return [
      ...(count === undefined
        ? []
        : [{ when: fuelling.when, says: plain(count) }]),
      ...(words === undefined
        ? []
        : [
            {
              when: fuelling.when,
              says: plain(words.text),
              ...(words.detail === undefined
                ? {}
                : { detail: plain(words.detail) }),
            },
          ]),
    ]
  })

type Verdict = 'under' | 'on-target' | 'over'

interface Amount {
  readonly planned: number
  readonly done: number
  readonly verdict: Verdict
}

interface InBand extends Range {
  readonly done: number
  readonly verdict: Verdict
}

interface ShownComparison {
  readonly completion: string
  readonly time: Amount | null
  readonly trainingLoad: Amount | null
  readonly steps:
    | readonly {
        readonly kind: string
        readonly time: Amount | null
        readonly pace: InBand | null
        readonly power: InBand | null
        readonly heartRate: InBand | null
        readonly trainingLoad: Amount | null
      }[]
    | null
}

const amount = (shown: (value: number) => Measure) => (each: Amount | null) =>
  each === null
    ? null
    : {
        planned: shown(each.planned),
        done: shown(each.done),
        verdict: each.verdict,
      }

const inBand =
  (band: (range: Range) => Band, shown: (value: number) => Measure) =>
  (each: InBand | null) =>
    each === null
      ? null
      : {
          planned: band(each),
          done: shown(each.done),
          verdict: each.verdict,
        }

/** How an Activity compares with its Workout, planned and done each with its unit and the app's words. */
export const comparisonShown = (comparison: ShownComparison) => ({
  completion: comparison.completion,
  time: amount(seconds)(comparison.time),
  trainingLoad: amount(trainingLoad)(comparison.trainingLoad),
  steps:
    comparison.steps?.map((each) => ({
      kind: each.kind,
      time: amount(seconds)(each.time),
      pace: inBand(paceBand, pace)(each.pace),
      power: inBand(powerBand, power)(each.power),
      heartRate: inBand(heartRateBand, heartRate)(each.heartRate),
      trainingLoad: amount(trainingLoad)(each.trainingLoad),
    })) ?? null,
})

const orNull =
  <T>(shown: (value: number) => T) =>
  (value: number | null | undefined): T | null =>
    value === null || value === undefined ? null : shown(value)

/** An Activity's measures, each with its unit and the app's words. */
export const activityMeasures = (activity: {
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly trainingLoad: number | null
  readonly elevationGainMeters?: number | null
  readonly best20MinutePower: number | null
}) => ({
  duration: seconds(activity.durationSeconds),
  distance: orNull(metres)(activity.distanceMeters),
  averageHeartRate: orNull(heartRate)(activity.averageHeartRate),
  averagePower: orNull(power)(activity.averagePower),
  trainingLoad: orNull(trainingLoad)(activity.trainingLoad),
  elevationGain: orNull(metres)(activity.elevationGainMeters),
  best20MinutePower: orNull(power)(activity.best20MinutePower),
})

/** Readiness with each part's value and usual range in its unit and the app's words, and each day with its weekday. */
export const readinessShown = (
  readiness: {
    readonly day: string
    readonly judgement: string | null
    readonly reasons: unknown
    readonly parts: readonly {
      readonly part: string
      readonly measure: string | null
      readonly provider: string | null
      readonly value: number | null
      readonly on: string | null
      readonly usualRange: Range | null
      readonly position: string | null
      readonly quality: string
      readonly history: number
      readonly moreDays: number
      readonly answer?: string
      readonly disagreement?: {
        readonly provider: string
        readonly value: number
      }
    }[]
  },
  today: string
) => ({
  day: shownDay(readiness.day, today),
  judgement: readiness.judgement,
  reasons: readiness.reasons,
  parts: readiness.parts.map(
    ({ value, on, usualRange: range, disagreement, ...part }) => ({
      ...part,
      value: value === null ? null : partValue(part.part, value),
      on: on === null ? null : shownDay(on, today),
      usualRange: range === null ? null : usualRange(part.part, range),
      ...(disagreement === undefined
        ? {}
        : {
            disagreement: {
              provider: disagreement.provider,
              value: partValue(part.part, disagreement.value),
            },
          }),
    })
  ),
})

type ShownTarget =
  | { readonly kind: 'finish' }
  | { readonly kind: 'time'; readonly seconds: number }

/** A Goal Event with its day, distance and Targets in the app's words. */
export const goalEventShown = (
  event: {
    readonly id: string
    readonly name: string
    readonly date: string
    readonly sport: string
    readonly distanceMeters: number
    readonly priority: string
    readonly minimumTarget: ShownTarget
    readonly stretchTarget: ShownTarget | null
  },
  today: string,
  clock: Clock
) => {
  const target = (each: ShownTarget) =>
    each.kind === 'finish'
      ? each
      : { kind: each.kind, time: raceTime(each.seconds, clock) }
  return {
    id: event.id,
    name: event.name,
    date: shownDay(event.date, today),
    sport: event.sport,
    distance: metres(event.distanceMeters),
    priority: event.priority,
    minimumTarget: target(event.minimumTarget),
    stretchTarget:
      event.stretchTarget === null ? null : target(event.stretchTarget),
  }
}

/** The times of a Goal Event's Targets, which share the clock of its Forecast. */
export const targetTimes = (
  ...targets: readonly (ShownTarget | null | undefined)[]
): number[] =>
  targets.flatMap((each) => (each?.kind === 'time' ? [each.seconds] : []))

type Params = Readonly<Record<string, string | number>>

// A judgement's durations and days in the app's words, every other number as it is.
const paramsShown = (params: Params, today: string) =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      typeof value === 'number' && /minutes$/i.test(key)
        ? minutes(value)
        : key === 'on' && typeof value === 'string'
          ? shownDay(value, today)
          : value,
    ])
  )

const judgedShown = (judged: Judged | Help | null, today: string) =>
  judged === null
    ? null
    : { code: judged.code, params: paramsShown(judged.params, today) }

/** A Forecast's factors, with Fitness's move on the day said as the change it makes, such as 0.6% slower, so no sign is left to read. */
export const factorsShown = (
  factors: readonly {
    readonly code: string
    readonly params: Readonly<Record<string, string | number>>
  }[]
) =>
  factors.map((factor) => {
    const { move, ...params } = factor.params
    if (factor.code !== 'fitness' || typeof move !== 'number') return factor
    const percent = Number((Math.abs(move) * 100).toFixed(1))
    return {
      code: factor.code,
      params: {
        ...params,
        change:
          percent === 0
            ? 'no change'
            : `${percent}% ${move > 0 ? 'faster' : 'slower'}`,
      },
    }
  })

/** A Goal Event's Strong Point, Limiter and what would help, or what judging waits for, as What to work on shows them; null for a Forecast worked out before they were judged. */
export const whatToWorkOnShown = (
  judgement: LimiterJudgement | undefined,
  today: string
) => {
  if (judgement === undefined) return null
  if (judgement.kind === 'waiting')
    return { judged: false, waitingFor: judgement.params }
  return {
    judged: true,
    strongPoint: judgedShown(judgement.strongPoint, today),
    limiter: judgedShown(judgement.limiter, today),
    whatWouldHelp: judgedShown(judgement.help, today),
  }
}
