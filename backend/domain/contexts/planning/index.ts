import { currentAthlete } from '@/domain/contexts/athletes'
import type { CommandHandlers } from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import { eraserOf } from '@/domain/db/eraser'
import { recordMessage } from '@/domain/outbox'
import {
  goalEvents,
  seasonPlanApprovals,
  seasonPlanVersions,
} from './adapters/tables'

import type { GoalEventPorts, SeasonPlanPorts } from './app/ports'
import * as useCases from './app/goal-events'
import * as seasonPlans from './app/season-plans'
import type { RedraftSkipped } from './app/season-plans'
import { planInputOf } from './adapters/plan-input'
import { postgresAthletesGoalEvents } from './adapters/postgres'
import { postgresAthletesSeasonPlans } from './adapters/season-plans-postgres'
import type { SeasonPlanAnswer } from './domain/season-plan'

export type {
  Answer,
  GoalEvent,
  GoalEventRefusal,
  GoalEventSport,
  Priority,
  Target,
  TimeTarget,
} from './domain/goal-event'
export type {
  SeasonPlanAnswer,
  SeasonPlanRefusal,
  SeasonPlanVersion,
} from './domain/season-plan'
export { goalEventsOf } from './queries/goal-events'
export {
  currentSeasonPlanOf,
  type SeasonPlansNow,
  seasonPlansOf,
} from './queries/season-plans'
export {
  athletesWithApprovedPlans,
  workoutsPlannedBetween,
} from './queries/workouts'
export {
  exercisesOf,
  type KeyedWorkout,
  keyedWorkoutsOf,
  workoutIdOf,
} from './domain/workouts'

const portsFor = (athlete: AthleteScope): GoalEventPorts => ({
  goalEvents: postgresAthletesGoalEvents(athlete),
  now: () => new Date(),
})

// An approval asks, in its own transaction, for the Workouts to be sent to the watch, and matched again.
const approvingSeasonPlans = (athlete: AthleteScope) => {
  const stored = postgresAthletesSeasonPlans(athlete)
  return {
    ...stored,
    approve: async (id: string) => {
      await stored.approve(id)
      if ((await currentAthlete(athlete)).synthetic) return
      await recordMessage(athlete, { type: 'deliver workouts', payload: {} })
      await recordMessage(athlete, { type: 'match activities', payload: {} })
    },
  }
}

const seasonPlanPortsFor = (athlete: AthleteScope): SeasonPlanPorts => ({
  seasonPlans: approvingSeasonPlans(athlete),
  inputFor: planInputOf(athlete),
  now: () => new Date(),
})

/** Drafts the Season Plan again after something it plans from changed, unless the newest Version already holds the change. */
export const redraftSeasonPlan = (
  athlete: AthleteScope,
  draft: { readonly id: string; readonly changedAt: Date }
): Promise<SeasonPlanAnswer | RedraftSkipped> =>
  seasonPlans.redraftSeasonPlan(seasonPlanPortsFor(athlete), draft)

/** The Commands this context owns, each answering in the Command's own transaction. */
export const planningCommands = {
  addGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.addGoalEvent(portsFor(athlete), payload, createdAt),
  changeGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.changeGoalEvent(portsFor(athlete), payload, createdAt),
  removeGoalEvent: (athlete, { id }) =>
    useCases.removeGoalEvent(portsFor(athlete), id),
  draftSeasonPlan: (athlete, payload) =>
    seasonPlans.draftSeasonPlan(seasonPlanPortsFor(athlete), payload),
  approveSeasonPlan: (athlete, { id }) =>
    seasonPlans.approveSeasonPlan(seasonPlanPortsFor(athlete), id),
} satisfies CommandHandlers<AthleteScope>

export const {
  addGoalEvent,
  changeGoalEvent,
  removeGoalEvent,
  draftSeasonPlan,
  approveSeasonPlan,
} = planningCommands

/** Deletes every Goal Event and Season Plan of an Athlete whose account is erased, approvals before the Versions they name. */
export const planningEraser = eraserOf(
  goalEvents,
  seasonPlanApprovals,
  seasonPlanVersions
)
