import type { Command, CommandAnswer } from '@repo/contracts'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'
import { handledCommands, latestChanges } from './adapters/tables'

import type { AthleteScope } from '@/domain/db/connection'

import type { CommandHandlers } from './domain/command'
import type { Sender } from './domain/order'
import { handleCommands as handleWith } from './app/handle-commands'
import { postgresCommandTransaction } from './adapters/postgres'
import { noop } from './commands/noop'

export { AVAILABILITY_PART, interruptionPart } from './domain/order'
export {
  ACCEPTED,
  type CommandFacts,
  type CommandHandler,
  type CommandHandlers,
  type CommandOutcome,
  refused,
  refusedForNow,
} from './domain/command'

/** The Commands this context owns. `noop` exists for the tests, so only the local API accepts it. */
export const syncCommands = { noop } satisfies CommandHandlers<AthleteScope>

/**
 * Handles the signed-in Athlete's Commands in order, each in a transaction
 * `asAthlete` opens, and answers those it handled before any error.
 */
export const handleCommands = ({
  commands,
  sender,
  handlers,
  asAthlete,
  onError,
}: {
  readonly commands: readonly Command[]
  readonly sender: Sender
  readonly handlers: CommandHandlers<AthleteScope>
  readonly asAthlete: <T>(
    work: (athlete: AthleteScope) => Promise<T>
  ) => Promise<T>
  readonly onError: (error: unknown, command: Command) => void
}): Promise<CommandAnswer[]> =>
  handleWith({
    commands,
    sender,
    handlers,
    inTransaction: (work) =>
      asAthlete((athlete) => work(postgresCommandTransaction(athlete))),
    onError,
  })

/** Forgets every Command an Athlete whose account is erased sent, and when they last changed what. */
export const syncEraser = eraserOf(handledCommands, latestChanges)

export const syncCopier: Copier = [
  copied(handledCommands),
  copied(latestChanges),
]
