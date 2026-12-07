import type { CommandName } from '@repo/contracts'

import { planningCommands } from '@/domain/contexts/planning'
import { athletesCommands } from '@/domain/contexts/athletes'
import { type CommandHandlers, syncCommands } from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'

/** Every Command's handler, from the context that owns it; a Command in the contract without one fails type-check. */
const COMMAND_HANDLERS = {
  ...syncCommands,
  ...planningCommands,
  ...athletesCommands,
} satisfies Required<CommandHandlers<AthleteScope>>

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
