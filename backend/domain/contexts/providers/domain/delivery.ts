import type {
  EnduranceWorkout,
  IntervalSet,
  SeasonPlan,
  Step,
  Targets,
  TemplateName,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

/** Where a Workout's Delivery stands: on its way, at Intervals.icu, or not there. */
export const DELIVERY_STATUSES = ['sending', 'sent', 'failed'] as const

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]

/** Why a Delivery failed: only `unreachable` passes by itself, the others wait for the Athlete to connect again. */
export const DELIVERY_FAILURES = [
  'unreachable',
  'no calendar access',
  'not connected',
] as const

export type DeliveryFailure = (typeof DELIVERY_FAILURES)[number]

/** One Workout's Delivery to Intervals.icu, as TrainWise keeps it. */
export interface Delivery {
  /** The Workout's day and its place among that day's endurance Workouts, such as `2026-12-09/0`. */
  readonly key: string
  readonly date: string
  readonly status: DeliveryStatus
  readonly failure: DeliveryFailure | null
  /** Intervals.icu's ID for the event, once it answered with one. */
  readonly eventId: string | null
  /** The event last sent, as canonical JSON, so an unchanged Workout is not sent again. */
  readonly content: string | null
}

/** A planned workout as Intervals.icu's bulk events endpoint takes it, its `EventEx`. */
export interface IntervalsEvent {
  readonly category: 'WORKOUT'
  readonly start_date_local: string
  readonly type: 'Run' | 'Ride'
  readonly name: string
  readonly description: string
  readonly moving_time: number
  readonly external_id: string
}

/** The event a Workout should be at Intervals.icu. */
export interface Wanted {
  readonly key: string
  readonly date: string
  readonly event: IntervalsEvent
  readonly content: string
}

// Writing planned workouts needs CALENDAR:WRITE, which implies reading them.
export const mayWriteCalendar = (scope: string): boolean =>
  scope.split(',').some((each) => each.trim() === 'CALENDAR:WRITE')

const DAY_MS = 24 * 60 * 60 * 1000
const BEHIND_MS = 12 * 60 * 60 * 1000
const AHEAD_MS = 14 * 60 * 60 * 1000

const dayAt = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/**
 * The days kept in step with Intervals.icu: today and the six after it,
 * wherever the Athlete is, since TrainWise does not know their time zone, so
 * from the earliest today anywhere to six days after the latest.
 */
export const deliveryWindow = (
  now: Date
): { readonly from: string; readonly to: string } => ({
  from: dayAt(now.getTime() - BEHIND_MS),
  to: dayAt(now.getTime() + AHEAD_MS + 6 * DAY_MS),
})

const TITLES: Readonly<Record<TemplateName, string>> = {
  'easy-run': 'Easy run',
  'long-run': 'Long run',
  'tempo-run': 'Tempo run',
  'threshold-run': 'Threshold run',
  'vo2max-run': 'VO2max run',
  'race-pace-run': 'Race pace run',
  'endurance-ride': 'Endurance ride',
  'long-ride': 'Long ride',
  'sweet-spot-ride': 'Sweet spot ride',
  'threshold-ride': 'Threshold ride',
  'vo2max-ride': 'VO2max ride',
  'strength-endurance': 'Strength endurance',
  'strength-maintenance': 'Strength maintenance',
}

const CUES: Readonly<Record<Step['kind'], string | null>> = {
  'warm-up': 'Warmup',
  work: 'Work',
  recovery: 'Recovery',
  'cool-down': 'Cooldown',
  steady: null,
}

const INTENSITY_CUES: Readonly<Record<Step['intensity'], string>> = {
  recovery: 'Recovery',
  endurance: 'Endurance',
  tempo: 'Tempo',
  'sweet-spot': 'Sweet spot',
  threshold: 'Threshold',
  vo2max: 'VO2max',
}

const duration = (minutes: number): string =>
  Number.isInteger(minutes) ? `${minutes}m` : `${Math.round(minutes * 60)}s`

const pace = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}/km`

/*
 * In the syntax of Intervals.icu's Workout Builder Syntax Quick Guide:
 * watts and pace as the engine set them, and a heart-rate Zone where neither
 * is known, since the guide documents no target in beats per minute.
 */
const target = ({ power, pace: paceRange, zone }: Targets): string | null => {
  if (power !== null) return `${power.low}-${power.high}w`
  if (paceRange !== null)
    return `${pace(paceRange.low)}-${pace(paceRange.high)} Pace`
  if (zone?.kind === 'heart-rate') return `Z${zone.number} HR`
  return null
}

const stepLine = (step: Step): string =>
  [
    '-',
    CUES[step.kind] ?? INTENSITY_CUES[step.intensity],
    duration(step.minutes),
    target(step.targets),
  ]
    .filter((part) => part !== null)
    .join(' ')

const mainLines = (main: Step | IntervalSet): string[] => {
  if (!('repeats' in main)) return [stepLine(main)]
  const steps = [main.work, ...(main.recovery === null ? [] : [main.recovery])]
  if (main.repeats === 1) return steps.map(stepLine)
  // The guide asks for an empty line around a repeat block.
  return ['', `Main set ${main.repeats}x`, ...steps.map(stepLine), '']
}

/** A Workout's steps as Intervals.icu's workout text, which it turns into the steps the watch shows. */
export const workoutText = (workout: EnduranceWorkout): string =>
  [
    ...(workout.warmUp === null ? [] : [stepLine(workout.warmUp)]),
    ...mainLines(workout.main),
    ...(workout.coolDown === null ? [] : [stepLine(workout.coolDown)]),
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** Names an event as TrainWise's own, per Athlete, since one Intervals.icu account may be connected to several. */
export const externalIdOf = (athleteId: string, key: string): string =>
  `trainwise:${athleteId}:${key}`

/**
 * The events the approved Season Plan wants at Intervals.icu for the days in
 * the window: every run and ride. Strength stays in the app, since the
 * watch cannot track sets, and a Goal Event is raced, not followed.
 */
export const wantedEvents = (
  athleteId: string,
  plan: SeasonPlan,
  window: { readonly from: string; readonly to: string }
): Wanted[] => {
  const perDay = new Map<string, number>()
  const wanted: Wanted[] = []
  for (const phase of plan.phases)
    for (const week of phase.weeks)
      for (const workout of week.workouts) {
        if (workout.kind === 'strength' || workout.kind === 'goal-event')
          continue
        if (workout.date < window.from || workout.date > window.to) continue
        const place = perDay.get(workout.date) ?? 0
        perDay.set(workout.date, place + 1)
        const key = `${workout.date}/${place}`
        const event: IntervalsEvent = {
          category: 'WORKOUT',
          start_date_local: `${workout.date}T00:00:00`,
          type: workout.sport === 'running' ? 'Run' : 'Ride',
          name: TITLES[workout.template],
          description: workoutText(workout),
          moving_time: Math.round(workout.minutes * 60),
          external_id: externalIdOf(athleteId, key),
        }
        wanted.push({
          key,
          date: workout.date,
          event,
          content: canonical(event),
        })
      }
  return wanted
}

/** What it takes to bring Intervals.icu in step with the plan. */
export interface DeliveryChanges {
  /** Sent new, or again because it changed or never arrived. */
  readonly send: readonly Wanted[]
  /** Workouts no longer planned on a day still to come, to delete at Intervals.icu. */
  readonly remove: readonly Delivery[]
  /** Deliveries of days already past, forgotten here and left as they are there. */
  readonly forget: readonly Delivery[]
}

export const changesFor = (
  wanted: readonly Wanted[],
  delivered: readonly Delivery[],
  window: { readonly from: string }
): DeliveryChanges => {
  const byKey = new Map(delivered.map((each) => [each.key, each]))
  const wantedKeys = new Set(wanted.map(({ key }) => key))
  return {
    send: wanted.filter(({ key, content }) => {
      const known = byKey.get(key)
      return known?.status !== 'sent' || known.content !== content
    }),
    remove: delivered.filter(
      ({ key, date }) => date >= window.from && !wantedKeys.has(key)
    ),
    forget: delivered.filter(({ date }) => date < window.from),
  }
}
