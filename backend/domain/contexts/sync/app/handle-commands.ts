import {
  type Command,
  type CommandAnswer,
  COMMAND_PAYLOADS,
  COMMAND_REFUSALS,
  type CommandName,
} from '@repo/contracts'

import {
  type CommandHandler,
  type CommandHandlers,
  type CommandOutcome,
  refused,
} from '../domain/command'
import type { CommandTransaction, InTransaction } from './ports'

const answerOf = (id: string, outcome: CommandOutcome): CommandAnswer =>
  outcome.status === 'accepted'
    ? { id, status: 'accepted' }
    : {
        id,
        status: 'refused',
        reason: outcome.reason,
        message: outcome.message,
      }

// Thrown to roll the Command's claim back with its transaction, so the ledger never keeps this refusal.
class RefusedForNow extends Error {
  constructor(readonly answer: CommandAnswer) {
    super('The Command was refused for now.')
    this.name = 'RefusedForNow'
  }
}

const isKnown = <Scope>(
  name: string,
  handlers: CommandHandlers<Scope>
): name is CommandName =>
  Object.hasOwn(COMMAND_PAYLOADS, name) && Object.hasOwn(handlers, name)

const decide = <Scope>(
  unit: CommandTransaction<Scope>,
  command: Command,
  name: CommandName,
  handlers: CommandHandlers<Scope>
): Promise<CommandOutcome> => {
  const payload = COMMAND_PAYLOADS[name].safeParse(command.payload)
  if (!payload.success)
    return Promise.resolve(
      refused(
        COMMAND_REFUSALS.invalidPayload,
        'This change was missing something TrainWise needs, so it was not saved.'
      )
    )
  // The name was checked above, so the handler and the payload belong together.
  const handle = handlers[name] as CommandHandler<CommandName, Scope>
  return unit.attempt((athlete) =>
    handle(athlete, payload.data, {
      id: command.id,
      createdAt: new Date(command.createdAt),
    })
  )
}

const handleOne = async <Scope>(
  unit: CommandTransaction<Scope>,
  command: Command,
  handlers: CommandHandlers<Scope>
): Promise<CommandAnswer> => {
  // Not remembered, so once the API knows the name, the same Command is handled.
  if (!isKnown(command.name, handlers))
    return answerOf(
      command.id,
      refused(
        COMMAND_REFUSALS.unknownCommand,
        'TrainWise does not know this change yet. Update the app and make it again.'
      )
    )
  const claim = await unit.ledger.claim(command.id, command.name)
  if (!claim.claimed) return answerOf(command.id, claim.outcome)
  const outcome = await decide(unit, command, command.name, handlers)
  if (outcome.status === 'refused' && outcome.remembered === false)
    throw new RefusedForNow(answerOf(command.id, outcome))
  await unit.ledger.settle(command.id, outcome)
  return answerOf(command.id, outcome)
}

/**
 * Handles Commands in the order given, each in its own transaction with its
 * ledger entry. It stops at the first one that throws, so a later Command
 * never lands before an earlier one, and answers only those it handled.
 */
export const handleCommands = async <Scope>({
  commands,
  handlers,
  inTransaction,
  onError,
}: {
  readonly commands: readonly Command[]
  readonly handlers: CommandHandlers<Scope>
  readonly inTransaction: InTransaction<Scope>
  readonly onError: (error: unknown, command: Command) => void
}): Promise<CommandAnswer[]> => {
  const answers: CommandAnswer[] = []
  for (const command of commands) {
    try {
      answers.push(
        await inTransaction((unit) => handleOne(unit, command, handlers))
      )
    } catch (error) {
      if (error instanceof RefusedForNow) {
        answers.push(error.answer)
        continue
      }
      onError(error, command)
      break
    }
  }
  return answers
}
