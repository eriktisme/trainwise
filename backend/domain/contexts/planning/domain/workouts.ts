import { v5 as uuidv5 } from 'uuid'

import type {
  PlannedDay,
  PlannedStep,
  PlannedWorkout,
} from '@/domain/contexts/training'
import {
  BANDS,
  type Exercise,
  loadOf,
  type SeasonPlan,
  type Step,
  type StrengthWorkout,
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

/** Every Workout of the plan, in its order, with its key. */
export const keyedWorkoutsOf = (plan: SeasonPlan): KeyedWorkout[] => {
  const places = new Map<string, number>()
  const keyed: KeyedWorkout[] = []
  for (const phase of plan.phases)
    for (const week of phase.weeks)
      for (const workout of week.workouts) {
        if (workout.kind === 'goal-event') {
          // Keyed by its Goal Event, so a race never shifts the places of the day's runs and rides.
          keyed.push({
            key: `${workout.date}/race-${workout.goalEventId}`,
            workout,
          })
          continue
        }
        const counter = `${workout.date}/${workout.kind === 'strength' ? 'strength-' : ''}`
        const place = places.get(counter) ?? 0
        places.set(counter, place + 1)
        keyed.push({ key: `${counter}${place}`, workout })
      }
  return keyed
}

/**
 * A strength Workout's exercises, or null for one drafted before engine
 * 1.3.0, which stored them as text such as `back squat 3x6`.
 */
export const exercisesOf = (
  workout: StrengthWorkout
): readonly Exercise[] | null =>
  workout.exercises.every(
    (each: unknown) => typeof each === 'object' && each !== null
  )
    ? workout.exercises
    : null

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
  if (workout.kind === 'goal-event' || workout.kind === 'strength') return []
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

const plannedOf = (
  athleteId: string,
  { key, workout }: KeyedWorkout
): PlannedWorkout => ({
  id: workoutIdOf(athleteId, key),
  date: workout.date,
  sport: workout.sport,
  seconds: workout.kind === 'goal-event' ? null : workout.minutes * 60,
  trainingLoad: workout.kind === 'goal-event' ? null : workout.trainingLoad,
  steps: stepsOf(workout),
})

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
