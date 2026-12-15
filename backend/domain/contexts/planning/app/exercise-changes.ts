import {
  type ExerciseChange,
  type ExerciseChangeRefusal,
  exerciseChangeReason,
  exercisesOf,
  withExercises,
} from '@/domain/engine'

import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { draftProposal } from './proposals'
import { inputAt } from './season-plans'

export type ExerciseChangeDrafted =
  | { readonly status: 'drafted' }
  | {
      readonly status: 'not drafted'
      readonly reason:
        | 'workout not found'
        | 'proposal too late'
        | 'no availability'
        | 'not offered'
    }
  | { readonly status: 'refused'; readonly refusal: ExerciseChangeRefusal }

/**
 * Drafts a Proposal changing the Exercises of one strength Workout of the
 * current Season Plan, once the Training Engine has checked the change and
 * prescribed each new Exercise. Only that Workout changes, on its own day,
 * so approving it keeps its ID and its Hevy routine is updated in place.
 */
export const draftExerciseChange = async (
  ports: ProposalPorts,
  idOf: (key: string) => string,
  {
    proposalId,
    workoutId,
    change,
  }: {
    readonly proposalId: string
    readonly workoutId: string
    readonly change: ExerciseChange
  }
): Promise<ExerciseChangeDrafted> => {
  await ports.seasonPlans.lock()
  if ((await ports.proposals.find(proposalId)) !== null)
    return { status: 'drafted' }
  const current = await ports.seasonPlans.current()
  const found = (current === null ? [] : keyedWorkoutsOf(current.plan)).find(
    ({ key }) => idOf(key) === workoutId
  )
  if (current === null || found === undefined)
    return { status: 'not drafted', reason: 'workout not found' }
  if (found.workout.date < (await ports.today()))
    return { status: 'not drafted', reason: 'proposal too late' }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return { status: 'not drafted', reason: 'no availability' }
  const changed = withExercises(input, found.workout, change)
  if ('refused' in changed)
    return { status: 'refused', refusal: changed.refused }
  const drafted = await draftProposal(ports, {
    id: proposalId,
    changes: [{ before: found.key, after: changed }],
    reasons: [
      exerciseChangeReason(
        found.workout.kind === 'strength'
          ? (exercisesOf(found.workout) ?? [])
          : [],
        exercisesOf(changed) ?? []
      ),
    ],
  })
  if (drafted.status === 'drafted') return { status: 'drafted' }
  if (drafted.status === 'not drafted' && drafted.reason === 'day begun')
    return { status: 'not drafted', reason: 'proposal too late' }
  return { status: 'not drafted', reason: 'not offered' }
}

// Without weights, so any Athlete's plan takes one.
const TEST_SWAPS = ['inverted-row', 'push-up', 'pike-push-up', 'side-plank']

/** For the app's end-to-end flows: swaps the first exercise of the next strength Workout for one it lacks. */
export const draftTestExerciseChange = async (
  ports: ProposalPorts,
  idOf: (key: string) => string,
  proposalId: string
): Promise<ExerciseChangeDrafted> => {
  const current = await ports.seasonPlans.current()
  const today = await ports.today()
  const next = (current === null ? [] : keyedWorkoutsOf(current.plan)).find(
    ({ workout }) => workout.kind === 'strength' && workout.date > today
  )
  const held =
    next?.workout.kind === 'strength'
      ? (exercisesOf(next.workout) ?? []).map(({ exercise }) => exercise)
      : []
  const to = TEST_SWAPS.find((key) => !held.includes(key))
  if (next === undefined || held[0] === undefined || to === undefined)
    return { status: 'not drafted', reason: 'workout not found' }
  return draftExerciseChange(ports, idOf, {
    proposalId,
    workoutId: idOf(next.key),
    change: { replace: [{ from: held[0], to }], add: [], remove: [] },
  })
}
