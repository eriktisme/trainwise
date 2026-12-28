import { COMMAND_REFUSALS, type CommandName } from '@repo/contracts'

import { accessEnded } from '@/domain/contexts/athletes'
import {
  type CommandHandler,
  type CommandHandlers,
  refused,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'

/**
 * Whether each Command changes the Season Plan or what it is built from,
 * which only access allows once an Athlete had it. A new one fails
 * type-check until it says.
 */
const CHANGES_PLAN: Readonly<Record<CommandName, boolean>> = {
  addGoalEvent: true,
  changeGoalEvent: true,
  removeGoalEvent: true,
  setAvailability: true,
  chooseSports: true,
  addInterruption: true,
  changeInterruption: true,
  endInterruption: true,
  // Deletes what may be health data, so it always works.
  removeInterruption: false,
  draftSeasonPlan: true,
  approveSeasonPlan: true,
  declineSeasonPlan: false,
  approveProposal: true,
  declineProposal: false,
  approveThresholdProposal: true,
  declineThresholdProposal: false,
  chooseWorkoutOption: true,
  applyWorkoutOption: true,
  undoWorkoutChange: true,
  changeWorkoutExercises: true,
  markExercise: true,
  proposeScenario: true,
  // Pain is always kept, whoever reports it.
  reportPain: false,
  recordCheckIn: false,
  recordWellness: false,
  answerActivityQuestion: false,
  explainActivity: false,
  rateEffort: false,
  hideBests: false,
  setCoachSettings: false,
  setTrackingChoice: false,
  answerConsent: false,
  dismissInsight: false,
  pinConversation: false,
  unpinConversation: false,
  archiveConversation: false,
  unarchiveConversation: false,
  deleteConversation: false,
  readWorkoutReview: false,
  dismissWorkoutReview: false,
  noop: false,
  draftTestProposal: false,
  planTestWorkoutToday: false,
  judgeTestWeek: false,
  raceTestGoalEvent: false,
  seedTestSeason: false,
}

const onceEnded =
  (
    handle: CommandHandler<CommandName, AthleteScope>
  ): CommandHandler<CommandName, AthleteScope> =>
  async (athlete, payload, command) =>
    (await accessEnded(athlete))
      ? refused(
          COMMAND_REFUSALS.subscriptionEnded,
          'Your subscription has ended, so your plan stays as it is. Subscribe again to change it.'
        )
      : handle(athlete, payload, command)

/** The handlers with each Command that changes the plan refused once the Athlete's access ended. */
export const refusedOnceEnded = <H extends CommandHandlers<AthleteScope>>(
  handlers: H
): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => [
      name,
      CHANGES_PLAN[name as CommandName]
        ? onceEnded(handle as CommandHandler<CommandName, AthleteScope>)
        : handle,
    ])
  ) as H
