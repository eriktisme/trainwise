import type {
  EnduranceWorkout,
  GoalEvent,
  IntervalSet,
  SeasonPlan,
  Step,
  Targets,
  TemplateName,
} from '@/domain/engine'
import { keyedWorkoutsOf } from '@/domain/contexts/planning'
import { canonical } from '@/domain/platform/canonical'
import { dayIn } from '@/domain/platform/time-zone'

/** Where a Workout's Delivery stands: on its way, at Intervals.icu, or not there. */
export const DELIVERY_STATUSES = ['sending', 'sent', 'failed'] as const

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]

/** Why a Delivery failed: only `unreachable` passes by itself; `routine limit`, Hevy's, waits for room in the Athlete's account, the others for them to connect again. */
export const DELIVERY_FAILURES = [
  'unreachable',
  'no calendar access',
  'not connected',
  'routine limit',
] as const

export type DeliveryFailure = (typeof DELIVERY_FAILURES)[number]

/** One Workout's Delivery to Intervals.icu, as TrainWise keeps it. */
export interface Delivery {
  /** The Workout's day and its place among that day's runs and rides, such as `2026-12-09/0`, or its day and Goal Event, `2026-12-09/race-{id}`. */
  readonly key: string
  readonly date: string
  readonly status: DeliveryStatus
  readonly failure: DeliveryFailure | null
  /** Intervals.icu's ID for the event, once it answered with one. */
  readonly eventId: string | null
  /** The event last sent, as canonical JSON, so an unchanged Workout is not sent again. */
  readonly content: string | null
}

/** A planned workout or race as Intervals.icu's bulk events endpoint takes it, its `EventEx`. */
export interface IntervalsEvent {
  readonly category: 'WORKOUT' | 'RACE_A' | 'RACE_B' | 'RACE_C'
  readonly start_date_local: string
  readonly type: 'Run' | 'Ride'
  readonly name: string
  readonly description?: string
  readonly moving_time?: number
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

/** Whether a day has not begun for the Athlete yet; with no zone, not anywhere, the furthest east included. */
export const beforeDayOf = (
  date: string,
  now: Date,
  timeZone: string | null
): boolean =>
  date >
  (timeZone === null ? dayAt(now.getTime() + AHEAD_MS) : dayIn(now, timeZone))

/** The days a Delivery may change, and the day before which its records are forgotten. */
export interface DeliveryWindow {
  readonly from: string
  readonly to: string
  readonly forgetBefore: string
}

/**
 * The Athlete's seven days from their own today, or from tomorrow once
 * today's Workout is done, so its event stays as it was done; with no time
 * zone, from the first day not yet begun anywhere but in the furthest east.
 */
export const deliveryWindow = (
  now: Date,
  timeZone: string | null,
  todayDone = false
): DeliveryWindow => {
  if (timeZone === null)
    return {
      from: dayAt(now.getTime() + AHEAD_MS),
      to: dayAt(now.getTime() + AHEAD_MS + 6 * DAY_MS),
      forgetBefore: dayAt(now.getTime() - BEHIND_MS),
    }
  const today = dayIn(now, timeZone)
  const start = Date.parse(`${today}T00:00:00Z`)
  return {
    from: todayDone ? dayAt(start + DAY_MS) : today,
    to: dayAt(start + 6 * DAY_MS),
    // Past everywhere, not only here, so an Athlete who flies west still has its Deliveries to remove.
    forgetBefore: dayAt(now.getTime() - BEHIND_MS),
  }
}

export const TITLES: Readonly<Record<TemplateName, string>> = {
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
  'threshold-test-run': 'Threshold test run',
  'threshold-test-ride': 'Threshold test ride',
  'strength-endurance': 'Strength endurance',
  'strength-maintenance': 'Strength maintenance',
  'bodyweight-strength': 'Bodyweight strength',
  'bodyweight-power': 'Bodyweight power',
  'bodyweight-maintenance': 'Bodyweight maintenance',
  'full-body-endurance': 'Full-body strength',
  'full-body-maintenance': 'Full-body maintenance',
  'bodyweight-full-body': 'Bodyweight full body',
  'bodyweight-full-body-power': 'Bodyweight full-body power',
  'bodyweight-full-body-maintenance': 'Bodyweight full-body maintenance',
  mobility: 'Mobility',
  'mobility-short': 'Mobility, shorter',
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

// Intervals.icu's Workout Builder syntax documents no target in beats per minute, so heart rate goes by Zone.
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
  const work = stepLine(main.work)
  // A block repeats every step in it, so with a recovery the last work step stands alone, and a set of N has N-1 recoveries.
  const [times, block, after] =
    main.recovery === null
      ? [main.repeats, [work], []]
      : [main.repeats - 1, [work, stepLine(main.recovery)], [work]]
  if (times === 0) return after
  if (times === 1) return [...block, ...after]
  // The guide asks for an empty line around a repeat block.
  return ['', `Main set ${times}x`, ...block, '', ...after]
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

const wantedOf = (
  athleteId: string,
  key: string,
  date: string,
  event: Omit<IntervalsEvent, 'start_date_local' | 'external_id'>
): Wanted => {
  const full: IntervalsEvent = {
    ...event,
    start_date_local: `${date}T00:00:00`,
    external_id: externalIdOf(athleteId, key),
  }
  return { key, date, event: full, content: canonical(full) }
}

/** The runs, rides and Goal Events of the window; strength and mobility stay in the app, since the watch cannot track sets or holds. */
export const wantedEvents = (
  athleteId: string,
  plan: SeasonPlan,
  goalEvents: readonly GoalEvent[],
  window: DeliveryWindow
): Wanted[] => {
  const wanted: Wanted[] = []
  for (const { key, workout } of keyedWorkoutsOf(plan)) {
    if (workout.kind === 'strength' || workout.kind === 'mobility') continue
    if (workout.date < window.from || workout.date > window.to) continue
    if (workout.kind === 'goal-event') {
      const goal = goalEvents.find(({ id }) => id === workout.goalEventId)
      if (goal === undefined) continue
      wanted.push(
        wantedOf(athleteId, key, workout.date, {
          category: `RACE_${goal.priority}`,
          type: goal.sport === 'running' ? 'Run' : 'Ride',
          name: goal.name,
        })
      )
      continue
    }
    const event: IntervalsEvent = {
      category: 'WORKOUT',
      start_date_local: `${workout.date}T00:00:00`,
      type: workout.sport === 'running' ? 'Run' : 'Ride',
      name: TITLES[workout.template],
      description: workoutText(workout),
      moving_time: Math.round(workout.minutes * 60),
      external_id: externalIdOf(athleteId, key),
    }
    wanted.push({ key, date: workout.date, event, content: canonical(event) })
  }
  return wanted
}

/** What it takes to bring Intervals.icu in step with the plan. */
export interface DeliveryChanges {
  /** Sent new, or again because it changed or never arrived. */
  readonly send: readonly Wanted[]
  /** Workouts no longer planned on a day still to come, to delete at Intervals.icu. */
  readonly remove: readonly Delivery[]
  /** Deliveries of days past everywhere, forgotten here and left as they are there. */
  readonly forget: readonly Delivery[]
}

export const changesFor = (
  wanted: readonly Wanted[],
  delivered: readonly Delivery[],
  window: DeliveryWindow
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
    forget: delivered.filter(({ date }) => date < window.forgetBefore),
  }
}
