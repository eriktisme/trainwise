import type { CommandName } from '@repo/contracts'

import { type NoAccess, whyNoAccess } from '@/domain/contexts/athletes'
import { whyPlanStays } from '@/domain/contexts/planning'
import {
  type CommandHandler,
  type CommandHandlers,
  refused,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'

/**
 * Whether each Command needs access: `always`, or only `once planned`, for
 * what setting up a first Season Plan takes, which goes on without it until
 * the Athlete approves one. A new one fails type-check until it says.
 */
const NEEDS_ACCESS: Readonly<
  Record<CommandName, 'once planned' | 'always' | 'never'>
> = {
  addGoalEvent: 'once planned',
  changeGoalEvent: 'once planned',
  removeGoalEvent: 'once planned',
  setAvailability: 'once planned',
  chooseSports: 'once planned',
  addInterruption: 'once planned',
  changeInterruption: 'once planned',
  endInterruption: 'once planned',
  // Deletes what may be health data, so it always works.
  removeInterruption: 'never',
  draftSeasonPlan: 'once planned',
  approveSeasonPlan: 'always',
  declineSeasonPlan: 'never',
  approveProposal: 'always',
  declineProposal: 'never',
  approveThresholdProposal: 'once planned',
  declineThresholdProposal: 'never',
  chooseWorkoutOption: 'always',
  applyWorkoutOption: 'always',
  undoWorkoutChange: 'always',
  changeWorkoutExercises: 'always',
  markExercise: 'once planned',
  proposeScenario: 'always',
  // Pain is always kept, whoever reports it.
  reportPain: 'never',
  recordCheckIn: 'never',
  recordWellness: 'never',
  answerActivityQuestion: 'never',
  explainActivity: 'never',
  rateEffort: 'never',
  hideBests: 'never',
  setCoachSettings: 'never',
  setTrackingChoice: 'never',
  answerConsent: 'never',
  dismissInsight: 'never',
  pinConversation: 'never',
  unpinConversation: 'never',
  archiveConversation: 'never',
  unarchiveConversation: 'never',
  deleteConversation: 'never',
  readWorkoutReview: 'never',
  dismissWorkoutReview: 'never',
  noop: 'never',
  draftTestProposal: 'never',
  planTestWorkoutToday: 'never',
  judgeTestWeek: 'never',
  raceTestGoalEvent: 'never',
  seedTestSeason: 'never',
}

const MESSAGES: Readonly<Record<NoAccess, string>> = {
  'subscription ended':
    'Your subscription has ended, so your plan stays as it is. Subscribe again to change it.',
  'free time ended':
    'Your free time has ended, so your plan stays as it is. Subscribe to change it.',
  'no subscription': 'Subscribe to start your plan.',
}

/** The handlers with each Command that needs access refused without it. */
export const refusedWithoutAccess = <H extends CommandHandlers<AthleteScope>>(
  handlers: H,
  launch: LaunchSettings
): H => {
  const checked =
    (
      handle: CommandHandler<CommandName, AthleteScope>,
      why: typeof whyNoAccess
    ): CommandHandler<CommandName, AthleteScope> =>
    async (athlete, payload, command) => {
      const noAccess = await why(athlete, launch)
      return noAccess === undefined
        ? handle(athlete, payload, command)
        : refused(noAccess, MESSAGES[noAccess])
    }
  return Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => {
      const needs = NEEDS_ACCESS[name as CommandName]
      return [
        name,
        needs === 'never'
          ? handle
          : checked(handle, needs === 'always' ? whyNoAccess : whyPlanStays),
      ]
    })
  ) as H
}
