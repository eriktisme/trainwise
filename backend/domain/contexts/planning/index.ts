import { currentAthlete, timeZoneOf } from '@/domain/contexts/athletes'
import type { CommandHandlers } from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import { eraserOf } from '@/domain/db/eraser'
import type { Reason } from '@/domain/engine'
import { recordMessage } from '@/domain/outbox'
import { log } from '@/domain/platform/log'
import {
  goalEvents,
  proposalAnswers,
  proposals,
  seasonPlanApprovals,
  seasonPlanVersions,
} from './adapters/tables'

import type {
  GoalEventPorts,
  ProposalPorts,
  SeasonPlanPorts,
} from './app/ports'
import * as useCases from './app/goal-events'
import * as proposalCases from './app/proposals'
import type { ProposalDrafted } from './app/proposals'
import * as seasonPlans from './app/season-plans'
import * as workoutOptionCases from './app/workout-options'
import type { RedraftSkipped } from './app/season-plans'
import { planInputOf } from './adapters/plan-input'
import { postgresAthletesGoalEvents } from './adapters/postgres'
import { postgresAthletesProposals } from './adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from './adapters/season-plans-postgres'
import type { WorkoutChange } from './domain/proposal'
import { workoutIdOf } from './domain/workouts'
import { type SeasonPlanAnswer, todayFor } from './domain/season-plan'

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
export type { ProposalDrafted } from './app/proposals'
export type { Proposal, WorkoutChange } from './domain/proposal'
export { goalEventsOf } from './queries/goal-events'
export type { WaitingProposal } from './app/proposals'
export type { KeyedOption, OptionsOfWorkout } from './app/workout-options'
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

const proposalPortsFor = (athlete: AthleteScope): ProposalPorts => {
  const ports = seasonPlanPortsFor(athlete)
  return {
    ...ports,
    proposals: postgresAthletesProposals(athlete),
    // The Athlete's today, from the time zone their phone last sent.
    today: async () => todayFor(ports.now(), await timeZoneOf(athlete)),
  }
}

/**
 * The Proposals the Athlete may still approve, as an Update carries them:
 * any that would only be refused is left out.
 */
export const proposalsOf = (athlete: AthleteScope) =>
  proposalCases.waitingProposals(proposalPortsFor(athlete))

/**
 * Drafts a Proposal against the current Season Plan, for what adapts the
 * plan on the server; the phone can only approve or decline one.
 */
export const draftProposal = (
  athlete: AthleteScope,
  draft: {
    readonly id: string
    readonly changes: readonly WorkoutChange[]
    readonly reasons: readonly Reason[]
  }
): Promise<ProposalDrafted> =>
  proposalCases.draftProposal(proposalPortsFor(athlete), draft)

/**
 * The Workout Options of each Workout from tomorrow to the end of next
 * Week, as an Update carries them, each with the rules it would break.
 */
export const workoutOptionsOf = (athlete: AthleteScope) =>
  workoutOptionCases.workoutOptions(proposalPortsFor(athlete))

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
  approveProposal: (athlete, { id }) =>
    proposalCases.approveProposal(proposalPortsFor(athlete), id),
  declineProposal: (athlete, { id }) =>
    proposalCases.declineProposal(proposalPortsFor(athlete), id),
  chooseWorkoutOption: (athlete, payload) =>
    workoutOptionCases.chooseWorkoutOption(
      proposalPortsFor(athlete),
      (key) => workoutIdOf(athlete.athleteId, key),
      payload,
      (reason) =>
        log({
          service: 'api',
          event: 'workout option not drafted',
          workoutId: payload.workoutId,
          reason,
        })
    ),
} satisfies CommandHandlers<AthleteScope>

export const {
  addGoalEvent,
  changeGoalEvent,
  removeGoalEvent,
  draftSeasonPlan,
  approveSeasonPlan,
  approveProposal,
  declineProposal,
  chooseWorkoutOption,
} = planningCommands

/** Deletes every Goal Event, Season Plan and Proposal of an Athlete whose account is erased, each row before the rows it names. */
export const planningEraser = eraserOf(
  goalEvents,
  proposalAnswers,
  proposals,
  seasonPlanApprovals,
  seasonPlanVersions
)
