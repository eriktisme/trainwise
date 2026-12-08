import type {
  PlannedExercise,
  PlannedWorkout,
  SeasonPlans,
  SeasonPlanVersion as PhoneVersion,
} from '@repo/contracts'

import {
  keyedWorkoutsOf,
  type SeasonPlanVersion,
  type SeasonPlansNow,
  workoutIdOf,
} from '@/domain/contexts/planning'
import {
  type Exercise,
  exercisesOf,
  type Step,
  type Workout,
} from '@/domain/engine'

const zoneOf = (step: Step): number | null => step.targets.zone?.number ?? null

// The phone names each exercise itself and needs no Hevy ID.
const exerciseForPhone = ({
  exercise,
  sets,
  eachSide,
  restSeconds,
  weight,
}: Exercise): PlannedExercise => ({
  exercise,
  // Every set of a Template's exercise is alike, so the first speaks for all.
  sets: sets.length,
  reps: sets[0]?.reps ?? null,
  seconds: sets[0]?.seconds ?? null,
  eachSide,
  restSeconds,
  kilograms: weight?.kind === 'kilograms' ? weight.kilograms : null,
  repsInReserve: weight?.kind === 'reps-in-reserve' ? weight.reps : null,
})

const workoutForPhone = (
  workout: Workout,
  id: string,
  listOf: (exercises: readonly Exercise[]) => number
): PlannedWorkout => {
  if (workout.kind === 'goal-event')
    return {
      id,
      date: workout.date,
      sport: workout.sport,
      kind: workout.kind,
      template: null,
      minutes: null,
      trainingLoad: null,
      goalEventId: workout.goalEventId,
      intervals: null,
      zone: null,
    }
  const shared = {
    id,
    date: workout.date,
    sport: workout.sport,
    kind: workout.kind,
    template: workout.template,
    minutes: workout.minutes,
    trainingLoad: workout.trainingLoad,
    goalEventId: null,
  }
  if (workout.kind === 'strength') {
    const exercises = exercisesOf(workout)
    return {
      ...shared,
      intervals: null,
      zone: null,
      ...(exercises === null ? {} : { exerciseList: listOf(exercises) }),
    }
  }
  const { main } = workout
  return 'repeats' in main
    ? {
        ...shared,
        intervals: { repeats: main.repeats, minutes: main.work.minutes },
        zone: zoneOf(main.work),
      }
    : { ...shared, intervals: null, zone: zoneOf(main) }
}

// Only what the screens show: the engine's input, reasons and step targets stay on the server.
const versionForPhone = (
  version: SeasonPlanVersion,
  approvedAt: Date | null,
  athleteId: string
): PhoneVersion => {
  // In the same order the phases, weeks and workouts below walk them.
  const ids = keyedWorkoutsOf(version.plan).map(({ key }) =>
    workoutIdOf(athleteId, key)
  )
  let next = 0
  const lists: PlannedExercise[][] = []
  const listIndex = new Map<string, number>()
  const listOf = (exercises: readonly Exercise[]): number => {
    const list = exercises.map(exerciseForPhone)
    const key = JSON.stringify(list)
    const known = listIndex.get(key)
    if (known !== undefined) return known
    listIndex.set(key, lists.length)
    lists.push(list)
    return lists.length - 1
  }
  const phases = version.plan.phases.map((phase) => ({
    kind: phase.kind,
    startsOn: phase.startsOn,
    endsOn: phase.endsOn,
    weeks: phase.weeks.map((week) => ({
      startsOn: week.startsOn,
      kind: week.kind,
      trainingLoad: week.trainingLoad,
      minutes: week.minutes,
      workouts: week.workouts.map((workout) =>
        workoutForPhone(workout, ids[next++] ?? '', listOf)
      ),
    })),
  }))
  return {
    id: version.id,
    basedOnId: version.basedOnId,
    draftedAt: version.draftedAt.toISOString(),
    approvedAt: approvedAt?.toISOString() ?? null,
    startsOn: version.plan.startsOn,
    phases,
    exerciseLists: lists,
  }
}

/** The current Season Plan and the Draft waiting, as an Update carries them to the phone. */
export const seasonPlansForPhone = (
  { current, draft }: SeasonPlansNow,
  athleteId: string
): SeasonPlans => ({
  current:
    current === null
      ? null
      : versionForPhone(current, current.approvedAt, athleteId),
  draft: draft === null ? null : versionForPhone(draft, null, athleteId),
})
