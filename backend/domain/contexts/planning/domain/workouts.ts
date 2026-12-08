import { v5 as uuidv5 } from 'uuid'

import type {
  PlannedDay,
  PlannedStep,
  PlannedWorkout,
} from '@/domain/contexts/training'
import {
  BANDS,
  loadOf,
  type SeasonPlan,
  type Step,
  type Workout,
} from '@/domain/engine'

// Fixed, so the same Version, day and place always give the same Workout ID.
const WORKOUT_NAMESPACE = '0b6f6d1e-6a43-5c1c-9f0e-3d2a7c8b4e51'

/**
 * A Workout's ID, made from its Version, its day and its place among that
 * day's Workouts, since the Training Engine's plan names none. A Version
 * never changes, so the ID never does either.
 */
export const workoutIdOf = (
  versionId: string,
  date: string,
  place: number
): string => uuidv5(`${versionId}:${date}:${place}`, WORKOUT_NAMESPACE)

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
  versionId: string,
  workout: Workout,
  place: number
): PlannedWorkout => ({
  id: workoutIdOf(versionId, workout.date, place),
  date: workout.date,
  sport: workout.sport,
  seconds: workout.kind === 'goal-event' ? null : workout.minutes * 60,
  trainingLoad: workout.kind === 'goal-event' ? null : workout.trainingLoad,
  steps: stepsOf(workout),
})

/** The first and last day a Season Plan covers. */
const daysCovered = (
  plan: SeasonPlan
): { readonly from: string; readonly until: string } => ({
  from: plan.startsOn,
  until: plan.phases.at(-1)?.endsOn ?? plan.startsOn,
})

/** Every day of the plan from `from` to `until`, both included, with the Workouts planned on it. */
export const plannedDaysOf = (
  versionId: string,
  plan: SeasonPlan,
  from: string,
  until: string
): PlannedDay[] => {
  const byDay = new Map<string, PlannedWorkout[]>()
  for (const phase of plan.phases)
    for (const week of phase.weeks)
      for (const workout of week.workouts) {
        if (workout.date < from || workout.date > until) continue
        const day = byDay.get(workout.date) ?? []
        day.push(plannedOf(versionId, workout, day.length))
        byDay.set(workout.date, day)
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
