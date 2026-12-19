import type {
  CoachCard,
  ForecastCard,
  ReadinessCard,
  WeekCard,
  WorkoutCard,
} from '@repo/contracts'
import type { Href } from 'expo-router'

import { EFFORTS } from '@/activities/effort'
import {
  formatCount,
  formatDays,
  formatDistance,
  formatDuration,
  formatHeartRate,
  formatLongDay,
  formatPace,
  formatPaceRange,
  formatPower,
  formatPowerRange,
} from '@/format/format'
import { addDays, dateOf } from '@/plan/days'
import { PHASE_NAMES } from '@/plan/season'
import { workoutTitle } from '@/plan/workout'
import { sportLabel } from '@/ui/sport'

type Sport = WeekCard['workouts'][number]['sport']

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const LONG_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

/** How a day's row stands against the plan, said in words beside its bar so it never rests on colour. */
export type RowTag = 'extra' | 'not-as-written' | 'missed' | 'done' | 'today'

export const TAG_WORDS: Readonly<Record<RowTag, string>> = {
  extra: 'Extra',
  'not-as-written': 'Not as written',
  missed: 'Missed',
  done: 'Done',
  today: 'Today',
}

export interface WeekRow {
  readonly key: string
  readonly title: string
  readonly sport: Sport
  /** Shares of the Week's longest row, 0 to 1, so every bar is on one time scale. */
  readonly planned: number
  readonly done: number
  readonly tag: RowTag | undefined
  /** "40 of 45 min", "1 h 40 planned" or "59 min". */
  readonly time: string
}

export interface WeekCardDay {
  readonly day: string
  readonly weekday: string
  readonly isToday: boolean
  /** Empty on a rest day. */
  readonly rows: readonly WeekRow[]
  /** In place of Rest on a day the Season Plan does not cover, as the Week screen says it. */
  readonly outside: string | undefined
}

export interface WeekCardView {
  readonly span: string
  /** "Base · week 1 of 4", as the Week screen writes it. */
  readonly place: string
  readonly time: { readonly done: string; readonly planned: string }
  readonly load: { readonly done: string; readonly planned: string }
  readonly days: readonly WeekCardDay[]
  readonly sports: readonly Sport[]
  /** The first Workout done but not as written, which gets its own line to its Activity. */
  readonly notAsWritten:
    | { readonly activityId: string; readonly words: string }
    | undefined
  /** What VoiceOver reads for the whole card. */
  readonly label: string
}

// "40 of 45 min" rather than "40 min of 45 min", while both are under an hour.
const doneOfPlanned = (done: number, planned: number): string =>
  done < 3600 && planned < 3600
    ? `${Math.round(done / 60)} of ${formatDuration(planned)}`
    : `${formatDuration(done)} of ${formatDuration(planned)}`

/** Runs of days the Season Plan does not cover read as one row, such as Mon to Fri, rather than the same words five times. */
const foldOutside = <
  Day extends {
    readonly weekday: string
    readonly outside: string | undefined
    readonly rows: readonly unknown[]
  },
>(
  days: readonly Day[]
): Day[] =>
  days.reduce<Day[]>((folded, day) => {
    const last = folded.at(-1)
    if (
      last === undefined ||
      day.outside === undefined ||
      day.rows.length > 0 ||
      last.outside !== day.outside ||
      last.rows.length > 0
    ) {
      return [...folded, day]
    }
    const first = last.weekday.split(' to ')[0]
    return [
      ...folded.slice(0, -1),
      { ...last, weekday: `${first} to ${day.weekday}` },
    ]
  }, [])

/** The Week card's days and rows, each Workout against what was done of it, and each extra Activity on its day. */
export const weekCardView = (card: WeekCard, today: string): WeekCardView => {
  const rowsOf = (day: string, isToday: boolean) => {
    const planned = card.workouts
      .filter((workout) => workout.date === day)
      .map((workout) => {
        const done = card.activities.filter(
          (activity) => activity.workoutId === workout.id
        )
        const seconds = done.reduce((sum, each) => sum + each.seconds, 0)
        const asWritten = done.every((each) => each.asWritten)
        const plannedSeconds = (workout.minutes ?? 0) * 60
        const tag: RowTag | undefined =
          done.length > 0
            ? asWritten
              ? 'done'
              : 'not-as-written'
            : workout.status === 'missed'
              ? 'missed'
              : isToday
                ? 'today'
                : undefined
        return {
          key: workout.id,
          title: workoutTitle(workout, undefined),
          sport: workout.sport,
          plannedSeconds,
          doneSeconds: seconds,
          tag,
          time:
            done.length > 0 || tag === 'missed'
              ? doneOfPlanned(seconds, plannedSeconds)
              : workout.minutes === null
                ? ''
                : `${formatDuration(plannedSeconds)} planned`,
          activityId: done.find((each) => !each.asWritten)?.id,
        }
      })
    const extra = card.activities
      .filter(
        (activity) => activity.date === day && activity.workoutId === null
      )
      .map((activity) => ({
        key: activity.id,
        title:
          activity.distanceMeters === null || activity.distanceMeters === 0
            ? sportLabel[activity.sport]
            : `${sportLabel[activity.sport]} · ${formatDistance(activity.distanceMeters)}`,
        sport: activity.sport,
        plannedSeconds: 0,
        doneSeconds: activity.seconds,
        tag: 'extra' as const,
        time: formatDuration(activity.seconds),
        activityId: undefined,
      }))
    return [...extra, ...planned]
  }
  const days = WEEKDAYS.map((weekday, index) => {
    const day = addDays(card.startsOn, index)
    const isToday = day === today
    const outside =
      day < card.covers.from
        ? 'Before your plan starts'
        : day > card.covers.until
          ? 'After your plan ends'
          : undefined
    return { day, weekday, isToday, rows: rowsOf(day, isToday), index, outside }
  })
  const most = Math.max(
    1,
    ...days.flatMap(({ rows }) =>
      rows.map((row) => Math.max(row.plannedSeconds, row.doneSeconds))
    )
  )
  const firstOff = days
    .flatMap(({ index, rows }) => rows.map((row) => ({ index, row })))
    .find(({ row }) => row.activityId !== undefined)
  const kept =
    card.endsOn < today &&
    card.workouts.length > 0 &&
    card.workouts.every((workout) => workout.status === 'done')
  const phase = PHASE_NAMES[card.phase.kind] ?? card.phase.kind
  const place = `${phase} · week ${card.phase.week} of ${card.phase.of}${kept ? ' · a Kept Week' : ''}`
  const span = formatDays(
    dateOf(card.startsOn),
    dateOf(card.endsOn),
    dateOf(today)
  )
  const time = {
    done: formatDuration(card.done.seconds),
    planned: formatDuration(card.planned.minutes * 60),
  }
  const load = {
    done: formatCount(card.done.trainingLoad),
    planned: formatCount(card.planned.trainingLoad),
  }
  const sports = (
    ['running', 'cycling', 'strength', 'mobility'] as const
  ).filter(
    (sport) =>
      card.workouts.some((each) => each.sport === sport) ||
      card.activities.some((each) => each.sport === sport)
  )
  const shown = days.map(({ day, weekday, isToday, rows, outside }) => ({
    outside,
    day,
    weekday,
    isToday,
    rows: rows.map(
      ({
        key,
        title,
        sport,
        plannedSeconds,
        doneSeconds,
        tag,
        time: words,
      }) => ({
        key,
        title,
        sport,
        planned: plannedSeconds / most,
        done: doneSeconds / most,
        tag,
        time: words,
      })
    ),
  }))
  const spokenDays = shown
    .filter(({ rows }) => rows.length > 0)
    .map(({ day, rows }) => {
      const weekday =
        LONG_WEEKDAYS[
          WEEKDAYS.indexOf(
            shown.find((each) => each.day === day)?.weekday ?? 'Mon'
          )
        ]
      return `${weekday}: ${rows.map((row) => [row.title, row.tag === undefined ? '' : TAG_WORDS[row.tag].toLowerCase(), row.time].filter((part) => part !== '').join(', ')).join('; ')}`
    })
  return {
    span,
    place,
    time,
    load,
    days: foldOutside(shown),
    sports,
    notAsWritten:
      firstOff === undefined || firstOff.row.activityId === undefined
        ? undefined
        : {
            activityId: firstOff.row.activityId,
            words: `${LONG_WEEKDAYS[firstOff.index]}’s ${firstOff.row.title}, planned against done`,
          },
    label: [
      `Your week, ${span}, ${place}.`,
      `Time ${time.done} of ${time.planned} planned; Training Load ${load.done} of ${load.planned} planned.`,
      ...spokenDays.map((each) => `${each}.`),
    ].join(' '),
  }
}

type Step = NonNullable<WorkoutCard['comparison']['steps']>[number]
type Measure = 'heartRate' | 'pace' | 'power'

// The measure each Sport's watch shows in a block, as the Activity screen judges it.
const MEASURES: Readonly<Record<Sport, readonly Measure[]>> = {
  running: ['pace', 'heartRate'],
  cycling: ['power', 'heartRate'],
  strength: [],
  mobility: [],
}

const MEASURE_NAMES: Readonly<Record<Measure, string>> = {
  heartRate: 'Heart rate',
  pace: 'Pace',
  power: 'Power',
}

const bandWords = (measure: Measure, low: number, high: number) => {
  const [from, to] = [Math.min(low, high), Math.max(low, high)]
  if (measure === 'pace') return formatPaceRange(from, to)
  if (measure === 'power') return formatPowerRange(from, to)
  return `${Math.round(from)}–${formatHeartRate(to)}`
}

const valueWords = (measure: Measure, value: number) =>
  measure === 'pace'
    ? formatPace(value)
    : measure === 'power'
      ? formatPower(value)
      : formatHeartRate(value)

/** The main set: the blocks' time done of planned, and the band they were held to against what was done in it. */
export interface MainSet {
  readonly name: string
  readonly done: string
  readonly planned: string
  /** Time done as a share of planned, 0 to 1. */
  readonly share: number
  readonly band:
    | {
        readonly name: string
        readonly low: number
        readonly high: number
        readonly value: number
        readonly done: string
        readonly planned: string
      }
    | undefined
}

/**
 * The Workout's main set, its work blocks, or undefined without steps. The
 * warm-up and cool-down stay on the Activity screen.
 */
export const mainSetOf = (card: WorkoutCard): MainSet | undefined => {
  const steps = card.comparison.steps ?? []
  const work = steps.filter(
    (step) => step.kind === 'work' || step.kind === 'steady'
  )
  if (work.length === 0) return undefined
  const planned = work.reduce((sum, step) => sum + (step.time?.planned ?? 0), 0)
  const done = work.reduce((sum, step) => sum + (step.time?.done ?? 0), 0)
  const name =
    work.length === 1 ? 'Main set' : `Main set, ${work.length} blocks`
  const measure = MEASURES[card.sport].find((each) =>
    work.some((step: Step) => step[each] !== null)
  )
  const banded =
    measure === undefined
      ? []
      : work.flatMap((step: Step) => {
          const band = step[measure]
          return band === null ? [] : [{ band, seconds: step.time?.done ?? 1 }]
        })
  const first = banded[0]?.band
  const seconds = banded.reduce((sum, each) => sum + each.seconds, 0)
  // The blocks' value weighed by the time spent in each, as one block of that length would read.
  const value =
    seconds === 0
      ? 0
      : banded.reduce((sum, each) => sum + each.band.done * each.seconds, 0) /
        seconds
  return {
    name,
    done:
      done < 3600 && planned < 3600
        ? `${Math.round(done / 60)}`
        : formatDuration(done),
    planned: `of ${formatDuration(planned)}`,
    share: planned === 0 ? 0 : Math.min(1, done / planned),
    band:
      measure === undefined || first === undefined
        ? undefined
        : {
            name: `${MEASURE_NAMES[measure]} in the main set`,
            low: first.low,
            high: first.high,
            value,
            done: `${valueWords(measure, value)} done`,
            planned: `${bandWords(measure, first.low, first.high)} planned`,
          },
  }
}

/** How hard it felt on a meter of five, with its word: 6 of 10 fills three and reads Hard. */
export const effortMeter = (
  effort: number
): { readonly filled: number; readonly word: string } => {
  const nearest = EFFORTS.reduce((best, each) =>
    Math.abs(each.value - effort) < Math.abs(best.value - effort) ? each : best
  )
  return {
    filled: Math.ceil(effort / 2),
    word: nearest.words.charAt(0).toUpperCase() + nearest.words.slice(1),
  }
}

/** "Tuesday 15 December", a card's day as its header says it. */
export const cardDay = (day: string, today: string): string =>
  formatLongDay(dateOf(day), dateOf(today))

/** The Readiness parts a card draws: what was measured, never the Check-in's answers or Form. */
export const measuredParts = (card: ReadinessCard) =>
  card.parts
    .filter(
      ({ part, value }) =>
        (part === 'sleep' || part === 'resting-heart-rate' || part === 'hrv') &&
        value !== null
    )
    .map((part) => ({
      ...part,
      measure: null,
      provider: null,
      on: card.day,
      moreDays: 0,
    }))

/** The screen a card opens, as it is now. */
export const cardRoute = (card: CoachCard): Href => {
  if (card.kind === 'week') return `/week/${card.startsOn}?from=Coach`
  if (card.kind === 'workout') return `/activity/${card.activityId}?from=Coach`
  if (card.kind === 'readiness') return '/readiness?from=Coach'
  return `/forecast?id=${card.goalEventId}&from=Coach`
}

/** A Forecast card as the phone keeps a Forecast, so the Forecast screen's words describe it. */
export const forecastRowOf = (card: ForecastCard) => ({
  goalEventId: card.goalEventId,
  day: card.workedOutOn,
  confidence: card.confidence,
  today: card.today,
  onTheDay: card.onTheDay,
  targets: card.targets,
  factors: [],
  gaps: card.gaps,
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
})

/** What the phone holds now of what a card drew, enough to tell whether it moved since. */
export type PhoneNow =
  | {
      readonly kind: 'week'
      readonly activityIds: readonly string[]
      readonly workouts: readonly {
        readonly id: string
        readonly minutes: number | null
      }[]
    }
  | {
      readonly kind: 'workout'
      readonly found: boolean
      readonly completion: string | null
      readonly effort: number | null
    }
  | {
      readonly kind: 'readiness'
      readonly judgement: string | null | undefined
    }
  | {
      readonly kind: 'forecast'
      readonly workedOutOn: string | undefined
    }

/**
 * What moved on the phone since the answer, in words, or undefined. The card
 * keeps what the Coach read; the line says the screen it opens differs.
 */
export const changedSince = (
  card: CoachCard,
  now: PhoneNow | undefined
): string | undefined => {
  if (now === undefined || now.kind !== card.kind) return undefined
  if (card.kind === 'week' && now.kind === 'week') {
    const known = new Set(card.activities.map(({ id }) => id))
    if (now.activityIds.some((id) => !known.has(id)))
      return 'An activity arrived after it. Opens your week as it is now.'
    const planned = new Map(
      card.workouts.map((each) => [each.id, each.minutes])
    )
    const moved =
      now.workouts.length !== card.workouts.length ||
      now.workouts.some(
        ({ id, minutes }) => !planned.has(id) || planned.get(id) !== minutes
      )
    return moved
      ? 'Your plan for this week changed after it. Opens your week as it is now.'
      : undefined
  }
  if (card.kind === 'workout' && now.kind === 'workout') {
    if (!now.found)
      return 'This activity is no longer matched to the Workout. Opens it as it is now.'
    if (
      now.effort !== card.effort ||
      now.completion !== card.comparison.completion
    )
      return 'This activity changed after it. Opens it as it is now.'
    return undefined
  }
  if (card.kind === 'readiness' && now.kind === 'readiness')
    return now.judgement !== undefined && now.judgement !== card.judgement
      ? 'Readiness was worked out again after it. Opens it as it is now.'
      : undefined
  if (card.kind === 'forecast' && now.kind === 'forecast')
    return now.workedOutOn !== undefined && now.workedOutOn > card.workedOutOn
      ? 'The forecast was worked out again after it. Opens it as it is now.'
      : undefined
  return undefined
}
