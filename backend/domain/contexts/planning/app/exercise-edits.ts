import {
  baseOf,
  changesNothing,
  editExercises,
  type ExerciseEdit,
  type ExerciseEditRefusal,
  fitsWeek,
  type ListedExercise,
  sessionLoad,
} from '@repo/strength'

import {
  exercisesEdited,
  exercisesOf,
  loadLimitOf,
  type SeasonPlan,
  strengthExerciseOf,
  type Week,
} from '@/domain/engine'

import {
  type ExerciseChange,
  withExerciseChanges,
} from '../domain/exercise-changes'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { inputAt } from './season-plans'
import { endOfNextWeek } from './workout-options'

/** The Athlete's own changes to strength Workouts, one per Workout. */
export interface AthletesExerciseChanges {
  readonly list: () => Promise<ExerciseChange[]>
  /** Replaces the Workout's change, if it had one. */
  readonly save: (change: ExerciseChange) => Promise<void>
  readonly remove: (workoutId: string) => Promise<void>
}

export interface ExerciseEditPorts extends ProposalPorts {
  readonly exerciseChanges: AthletesExerciseChanges
  /** The exercises of the Athlete's Exercise List with these Hevy IDs. */
  readonly listed: (ids: readonly string[]) => Promise<ListedExercise[]>
  readonly hevyConnected: () => Promise<boolean>
  /** Asks for the changed Workout to be sent to Hevy, for a real Athlete. */
  readonly deliver: () => Promise<void>
  readonly idOf: (key: string) => string
}

export type ExerciseEditAnswer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: string
      readonly message: string
    }

const refused = (reason: string, message: string): ExerciseEditAnswer => ({
  status: 'refused',
  reason,
  message,
})

const WHY: {
  readonly [Code in ExerciseEditRefusal['code']]: (
    refusal: Extract<ExerciseEditRefusal, { code: Code }>
  ) => ExerciseEditAnswer
} = {
  'exercises-moved-on': () =>
    refused(
      'exercises moved on',
      'Your plan changed this workout’s exercises since, so your change was undone.'
    ),
  'not-in-list': () =>
    refused(
      'exercise not in list',
      'That exercise is no longer in your Hevy list, so your change was undone.'
    ),
  'not-strength': ({ exercise }) =>
    refused(
      'not a strength exercise',
      `${exercise} is cardio or counted in distance, so it cannot go in a strength workout.`
    ),
  'needs-gym': ({ exercise }) =>
    refused(
      'needs gym',
      `${exercise} takes weights, and your settings say you have no gym, so your change was undone.`
    ),
  'already-in-workout': ({ exercise }) =>
    refused(
      'exercise twice',
      `${exercise} is already in this workout, so your change was undone.`
    ),
  'out-of-range': ({ exercise }) =>
    refused(
      'out of range',
      `Those sets and reps are outside what TrainWise allows for ${exercise}, so your change was undone.`
    ),
}

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

/**
 * Changes one strength Workout's Exercises as the Athlete's own change, at
 * once and with no Proposal, after checking it again as the phone did: a
 * Workout of the current Season Plan from today, while it is not done, to
 * the end of next Week, an Athlete with Hevy, the shared rules of
 * `editExercises`, and the Week's load limit. Edits that change nothing
 * undo the change. The changed Workout is sent to Hevy again.
 */
export const changeWorkoutExercises = async (
  ports: ExerciseEditPorts,
  {
    workoutId,
    exercises: edits,
  }: {
    readonly workoutId: string
    readonly exercises: readonly ExerciseEdit[]
  },
  changedAt: Date
): Promise<ExerciseEditAnswer> => {
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  const found = (current === null ? [] : keyedWorkoutsOf(current.plan)).find(
    ({ key }) => ports.idOf(key) === workoutId
  )
  const planned =
    found?.workout.kind === 'strength' ? exercisesOf(found.workout) : null
  if (current === null || found === undefined || planned === null)
    return refused(
      'workout not found',
      'That workout is no longer in your plan, so your change was undone.'
    )
  if (!(await ports.hevyConnected()))
    return refused(
      'hevy not connected',
      'Changing a workout’s exercises needs Hevy connected, so your change was undone.'
    )
  const today = await ports.today()
  const { date, minutes } = found.workout as { date: string; minutes: number }
  if (date < today || (date === today && (await ports.todayDone())))
    return refused(
      'workout done',
      'That workout is done or past, so your change was undone.'
    )
  if (date > endOfNextWeek(today))
    return refused(
      'workout too far ahead',
      'Only workouts up to the end of next week can be changed, so your change was undone.'
    )
  const input = await inputAt(ports, current.input.startsOn)
  const listed = await ports.listed(
    edits.flatMap(({ to }) => (to === null ? [] : [to]))
  )
  const asPlanned = planned.map(strengthExerciseOf)
  const edited = editExercises(asPlanned, minutes, edits, {
    listed: (id) => listed.find((each) => each.hevyTemplateId === id),
    gymAccess: input?.availability.gymAccess ?? false,
  })
  if ('refused' in edited)
    return (
      WHY[edited.refused.code] as (r: ExerciseEditRefusal) => ExerciseEditAnswer
    )(edited.refused)
  if (changesNothing(asPlanned, edits)) {
    await ports.exerciseChanges.remove(workoutId)
    await ports.deliver()
    return { status: 'accepted' }
  }
  const changes = await ports.exerciseChanges.list()
  const plan = withExerciseChanges(current.plan, changes, ports.idOf)
  const week = weeksOf(current.plan).find(({ workouts }) =>
    workouts.includes(found.workout)
  )
  const now = weeksOf(plan).find(({ startsOn }) => startsOn === week?.startsOn)
  const changedNow = keyedWorkoutsOf(plan).find(
    ({ key }) => ports.idOf(key) === workoutId
  )?.workout
  const plannedLoad =
    found.workout.kind === 'strength' ? found.workout.trainingLoad : 0
  const before =
    changedNow?.kind === 'strength' ? changedNow.trainingLoad : plannedLoad
  const after = sessionLoad(plannedLoad, edited)
  if (
    week !== undefined &&
    now !== undefined &&
    !fitsWeek(
      {
        // An engine that kept no ceiling leaves no limit to keep to.
        limit: Number.isFinite(loadLimitOf(week)) ? loadLimitOf(week) : null,
        trainingLoad: now.trainingLoad,
      },
      before,
      after
    )
  )
    return refused(
      'week load limit',
      'That puts this week’s load above what its plan allows, so your change was undone.'
    )
  await ports.exerciseChanges.save({
    workoutId,
    date,
    base: baseOf(asPlanned),
    edits,
    changed: exercisesEdited(planned, edited, input?.strengthHistory ?? []),
    trainingLoad: after,
    changedAt,
  })
  await ports.deliver()
  return { status: 'accepted' }
}
