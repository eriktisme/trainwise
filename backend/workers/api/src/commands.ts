import type { CommandName } from '@repo/contracts'

import { planningCommands } from '@/domain/contexts/planning'
import { athletesCommands } from '@/domain/contexts/athletes'
import {
  type CommandHandler,
  type CommandHandlers,
  syncCommands,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'

/*
 * The Commands that change what the Training Engine plans from. Each one
 * accepted records a message in its own transaction, and the jobs Worker
 * drafts the Season Plan again once the Athlete's changes settle.
 */
const CHANGES_PLAN_INPUTS = [
  'addGoalEvent',
  'changeGoalEvent',
  'removeGoalEvent',
  'setAvailability',
  'addInterruption',
  'changeInterruption',
  'endInterruption',
  'removeInterruption',
] as const satisfies readonly CommandName[]

const announcingPlanInputs =
  <N extends CommandName>(
    handle: CommandHandler<N, AthleteScope>
  ): CommandHandler<N, AthleteScope> =>
  async (athlete, payload, command) => {
    const outcome = await handle(athlete, payload, command)
    if (outcome.status === 'accepted')
      await recordMessage(athlete, {
        type: 'season plan inputs changed',
        payload: {},
      })
    return outcome
  }

const HANDLERS = {
  ...syncCommands,
  ...planningCommands,
  ...athletesCommands,
} satisfies Required<CommandHandlers<AthleteScope>>

/** Every Command's handler, from the context that owns it; a Command in the contract without one fails type-check. */
const COMMAND_HANDLERS: Required<CommandHandlers<AthleteScope>> = {
  ...HANDLERS,
  ...Object.fromEntries(
    CHANGES_PLAN_INPUTS.map((name) => [
      name,
      announcingPlanInputs(
        HANDLERS[name] as CommandHandler<CommandName, AthleteScope>
      ),
    ])
  ),
}

// Only locally, for the tests: anyone signed in could fill a deployed outbox with it.
const LOCAL_ONLY: ReadonlySet<CommandName> = new Set(['noop'])

/** The handlers the API runs in an environment; a Command left out is refused as unknown. */
export const commandHandlersFor = (
  environment: string | undefined
): CommandHandlers<AthleteScope> =>
  environment === 'local'
    ? COMMAND_HANDLERS
    : Object.fromEntries(
        Object.entries(COMMAND_HANDLERS).filter(
          ([name]) => !LOCAL_ONLY.has(name as CommandName)
        )
      )
