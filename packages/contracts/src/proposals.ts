import { z } from 'zod'

import {
  PlannedExercise,
  PlannedReason,
  PlannedStep,
  PlannedTradeOff,
  PlannedWorkout,
  StepTargets,
} from './season-plans'

/** The payload of the command that makes a Proposal's changes the next Version of the Season Plan. */
export const ApproveProposal = z.object({ id: z.uuid() })

export type ApproveProposal = z.infer<typeof ApproveProposal>

/** The payload of the command that leaves the Season Plan as it is and stops offering the Proposal. */
export const DeclineProposal = z.object({ id: z.uuid() })

export type DeclineProposal = z.infer<typeof DeclineProposal>

/** One Workout a Proposal adds, removes, moves or changes. */
export const WorkoutChange = z.object({
  /** The ID of the Workout in the current Season Plan it changes, or null for one it adds. */
  before: z.uuid().nullable(),
  /** The Workout as it will be, with the ID it will have, or null for one it removes. */
  after: PlannedWorkout.nullable(),
})

export type WorkoutChange = z.infer<typeof WorkoutChange>

/**
 * A change to part of the Season Plan waiting for the Athlete's approval, as
 * the phone keeps it. Its Workouts' `steps`, `exerciseList` and `reasons`
 * are places in its own `steps`, `exerciseLists` and `workoutReasons`, as a
 * Version's are in its `steps`, `exerciseLists` and `reasons`.
 */
export const Proposal = z.object({
  id: z.uuid(),
  /** The Version it was drafted against, which is the current Season Plan while it waits. */
  seasonPlanId: z.uuid(),
  draftedAt: z.iso.datetime(),
  /** Why it is proposed, as the engine's reason codes, which the phone words; one it has no words for is skipped. */
  reasons: z.array(PlannedTradeOff).max(20),
  changes: z.array(WorkoutChange).min(1).max(100),
  exerciseLists: z.array(z.array(PlannedExercise).max(30)).max(100),
  steps: z.array(PlannedStep).max(500),
  targets: z.array(StepTargets).max(100),
  /** Each distinct reason its Workouts give, once; absent from an older API. */
  workoutReasons: z.array(PlannedReason).max(2000).optional(),
})

export type Proposal = z.infer<typeof Proposal>
