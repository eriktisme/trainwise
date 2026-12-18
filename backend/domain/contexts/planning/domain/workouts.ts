import { v5 as uuidv5 } from 'uuid'

import type {
  PlannedDay,
  PlannedStep,
  PlannedWorkout,
} from '@/domain/contexts/training'
import {
  BANDS,
  type Intensity,
  loadOf,
  type SeasonPlan,
  type Step,
  type Workout,
} from '@/domain/engine'

// Fixed, so the same Athlete and key always give the same Workout ID.
const WORKOUT_NAMESPACE = '0b6f6d1e-6a43-5c1c-9f0e-3d2a7c8b4e51'

/** A Workout of a Season Plan with the key that names it. */
export interface KeyedWorkout {
  /**
   * Which Workout it is, by its day and place: a run or ride by its place
   * among that day's runs and rides, such as `2026-12-09/0`, a Goal Event by
   * its ID, `2026-12-09/race-{id}`, and strength by its place among that
   * day's strength sessions, `2026-12-09/strength-0`. A new Version keeps
   * the key of a Workout on the same day and place, so its Delivery and an
   * answer naming it still find it.
   */
  readonly key: string
  readonly workout: Workout
}

/** The place a key names on its day, such as 1 for `2027-01-07/1` under `2027-01-07/`, or null for another kind of key. */
export const placeOf = (key: string, counter: string): number | null =>
  key.startsWith(counter) && /^\d+$/.test(key.slice(counter.length))
    ? Number(key.slice(counter.length))
    : null

/** What a Workout's place on its day counts from: strength and mobility each their own, so neither shifts the places of the day's runs and rides. */
export const counterOf = (workout: Exclude<Workout, { kind: 'goal-event' }>) =>
  `${workout.date}/${workout.kind === 'strength' || workout.kind === 'mobility' ? `${workout.kind}-` : ''}`

/** Every Workout of the plan, in its order, with its key. */
export const keyedWorkoutsOf = (plan: SeasonPlan): KeyedWorkout[] => {
  const workouts = plan.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  const taken = new Set(
    workouts.flatMap((w) => (w.kind === 'goal-event' ? [] : (w.key ?? [])))
  )
  const places = new Map<string, number>()
  const keyed: KeyedWorkout[] = []
  for (const workout of workouts) {
    if (workout.kind === 'goal-event') {
      // Keyed by its Goal Event, so a race never shifts the places of the day's runs and rides.
      keyed.push({
        key: `${workout.date}/race-${workout.goalEventId}`,
        workout,
      })
      continue
    }
    if (workout.key !== undefined) {
      keyed.push({ key: workout.key, workout })
      continue
    }
    const counter = counterOf(workout)
    // After every place its day has taken, never a lower one a removed Workout freed.
    const highest = Math.max(
      -1,
      ...[...taken].flatMap((key) => placeOf(key, counter) ?? [])
    )
    const place = Math.max(places.get(counter) ?? 0, highest + 1)
    places.set(counter, place + 1)
    taken.add(`${counter}${place}`)
    keyed.push({ key: `${counter}${place}`, workout })
  }
  return keyed
}

/** A Workout's ID: from the external ID Intervals.icu is sent for it, `trainwise:{athleteId}:{key}`. */
export const workoutIdOf = (athleteId: string, key: string): string =>
  uuidv5(`trainwise:${athleteId}:${key}`, WORKOUT_NAMESPACE)

const stepOf = (step: Step): PlannedStep => ({
  kind: step.kind,
  seconds: Math.round(step.minutes * 60),
  pace: step.targets.pace,
  power: step.targets.power,
  heartRate: step.targets.heartRate,
  trainingLoad: loadOf(step.minutes, BANDS[step.intensity].factor),
})

// Each repeat is a step of its own, in the order the Athlete does them.
const stepsOf = (workout: Workout): PlannedStep[] => {
  if (
    workout.kind === 'goal-event' ||
    workout.kind === 'strength' ||
    workout.kind === 'mobility'
  )
    return []
  const { main } = workout
  const middle =
    'repeats' in main
      ? Array.from({ length: main.repeats }, (_, index) => [
          stepOf(main.work),
          ...(main.recovery !== null && index < main.repeats - 1
            ? [stepOf(main.recovery)]
            : []),
        ]).flat()
      : [stepOf(main)]
  return [
    ...(workout.warmUp === null ? [] : [stepOf(workout.warmUp)]),
    ...middle,
    ...(workout.coolDown === null ? [] : [stepOf(workout.coolDown)]),
  ]
}

// How hard each intensity is meant to feel on the Athlete's 1 to 10 scale, as session RPE reads it, so a rated effort far from it stands out.
const INTENDED_EFFORT: Readonly<Record<Intensity, number>> = {
  recovery: 2,
  endurance: 3,
  tempo: 5,
  'sweet-spot': 6,
  threshold: 7,
  vo2max: 8,
}

// A run or ride is meant to feel as its main step, the repeats of an interval session.
const effortOf = (workout: Workout): number | null => {
  if (
    workout.kind === 'goal-event' ||
    workout.kind === 'strength' ||
    workout.kind === 'mobility'
  )
    return null
  const { main } = workout
  return INTENDED_EFFORT[
    'repeats' in main ? main.work.intensity : main.intensity
  ]
}

// Moved by hand, or swapped off today for Readiness, which names the Workout brought in its place; either may have been done before the change synced.
const movedOf = (
  workout: Workout
): { readonly from: string | null; readonly with: string | null } => {
  const move = workout.reasons.find(
    ({ code, params }) =>
      code === 'moved' ||
      (code === 'swapped-for-readiness' && typeof params.with === 'string')
  )?.params
  return {
    from: typeof move?.from === 'string' ? move.from : null,
    with: typeof move?.with === 'string' ? move.with : null,
  }
}

const plannedOf = (
  athleteId: string,
  { key, workout }: KeyedWorkout
): PlannedWorkout => {
  const move = movedOf(workout)
  return {
    id: workoutIdOf(athleteId, key),
    date: workout.date,
    movedFrom: move.from,
    swappedWith: move.with === null ? null : workoutIdOf(athleteId, move.with),
    sport: workout.sport,
    seconds: workout.kind === 'goal-event' ? null : workout.minutes * 60,
    trainingLoad: workout.kind === 'goal-event' ? null : workout.trainingLoad,
    effort: effortOf(workout),
    steps: stepsOf(workout),
  }
}

/** The first and last day a Season Plan covers. */
export const daysCovered = (
  plan: SeasonPlan
): { readonly from: string; readonly until: string } => ({
  from: plan.startsOn,
  until: plan.phases.at(-1)?.endsOn ?? plan.startsOn,
})

/** Every day of the plan from `from` to `until`, both included, with the Workouts planned on it. */
export const plannedDaysOf = (
  athleteId: string,
  plan: SeasonPlan,
  from: string,
  until: string
): PlannedDay[] => {
  const byDay = new Map<string, PlannedWorkout[]>()
  for (const keyed of keyedWorkoutsOf(plan)) {
    const { date } = keyed.workout
    if (date < from || date > until) continue
    byDay.set(date, [...(byDay.get(date) ?? []), plannedOf(athleteId, keyed)])
  }
  const covered = daysCovered(plan)
  const days: PlannedDay[] = []
  const first = from > covered.from ? from : covered.from
  const last = until < covered.until ? until : covered.until
  for (let day = first; day <= last; day = nextDay(day))
    days.push({ date: day, workouts: byDay.get(day) ?? [] })
  return days
}

const nextDay = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

/** An approved Version's first day and, when it has Weeks, its last. */
export interface ApprovedSpan {
  readonly id: string
  readonly startsOn: string
  readonly endsOn: string | null
}

/**
 * Which Version decides which days from `from` to `until`, given the
 * approved Versions, last approved first. The one approved last decides
 * every day from its first on and none after its last; each earlier one
 * decides only the days before every later one's first.
 */
export const daysDecidedBy = (
  approved: readonly ApprovedSpan[],
  from: string,
  until: string
): { readonly id: string; readonly from: string; readonly until: string }[] => {
  const decided: { id: string; from: string; until: string }[] = []
  let before: string | null = null
  for (const version of approved) {
    const ends = version.endsOn ?? version.startsOn
    const limits = [
      ends,
      until,
      ...(before === null ? [] : [dayBefore(before)]),
    ]
    const last = limits.toSorted()[0] ?? ends
    const first = version.startsOn > from ? version.startsOn : from
    if (first <= last)
      decided.push({ id: version.id, from: first, until: last })
    if (before === null || version.startsOn < before) before = version.startsOn
    if (before <= from) break
  }
  return decided
}

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
