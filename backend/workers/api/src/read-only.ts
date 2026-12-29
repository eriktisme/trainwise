import { COMMAND_ACCESS, type CommandName } from '@repo/contracts'

import { type NoAccess, whyNoAccess } from '@/domain/contexts/athletes'
import { whyPlanStays } from '@/domain/contexts/planning'
import {
  type CommandHandler,
  type CommandHandlers,
  refused,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'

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
      why: typeof whyPlanStays
    ): CommandHandler<CommandName, AthleteScope> =>
    async (athlete, payload, command) => {
      const noAccess = await why(athlete, launch)
      return noAccess === undefined
        ? handle(athlete, payload, command)
        : refused(noAccess, MESSAGES[noAccess])
    }
  return Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => {
      const needs = COMMAND_ACCESS[name as CommandName]
      return [
        name,
        needs === 'never'
          ? handle
          : checked(handle, needs === 'always' ? whyNoAccess : whyPlanStays),
      ]
    })
  ) as H
}
