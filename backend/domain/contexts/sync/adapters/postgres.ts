import { COMMAND_REFUSALS } from '@repo/contracts'
import { and, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { type CommandOutcome, refused } from '../domain/command'
import type { CommandLedger, CommandTransaction } from '../app/ports'
import { handledCommands } from './tables'

interface PostgresError {
  readonly code: string
  readonly constraint?: string
}

// Drizzle wraps the driver's error, so the SQLSTATE sits somewhere down the causes.
const postgresErrorOf = (error: unknown): PostgresError | undefined => {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const code: unknown = Reflect.get(cause, 'code')
    const constraint: unknown = Reflect.get(cause, 'constraint')
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code))
      return {
        code,
        constraint: typeof constraint === 'string' ? constraint : undefined,
      }
  }
  return undefined
}

// Only a primary key: another unique index says something other than "this ID is taken".
const isTakenId = ({ code, constraint }: PostgresError): boolean =>
  code === '23505' && constraint?.endsWith('_pkey') === true

// Data (22) and integrity (23) errors come from what the Command carried, so sending it again cannot help.
const isFromTheCommand = ({ code }: PostgresError): boolean =>
  code.startsWith('22') || code.startsWith('23')

// Thrown only to roll a refused handler's writes back to its savepoint.
class Refusal extends Error {
  constructor(readonly outcome: CommandOutcome) {
    super('The Command was refused.')
    this.name = 'Refusal'
  }
}

export const postgresCommandLedger = ({
  tx,
  athleteId,
}: AthleteScope): CommandLedger => {
  const thisCommand = (commandId: string) =>
    and(
      eq(handledCommands.athleteId, athleteId),
      eq(handledCommands.commandId, commandId)
    )
  return {
    claim: async (commandId, name) => {
      // A concurrent claim of the same Command waits here on the key until the other transaction ends.
      const [claimed] = await tx
        .insert(handledCommands)
        .values({ athleteId, commandId, name })
        .onConflictDoNothing()
        .returning({ commandId: handledCommands.commandId })
      if (claimed !== undefined) return { claimed: true }
      const [stored] = await tx
        .select()
        .from(handledCommands)
        .where(thisCommand(commandId))
      if (stored?.outcome === 'accepted')
        return { claimed: false, outcome: { status: 'accepted' } }
      if (
        stored?.outcome === 'refused' &&
        stored.reason !== null &&
        stored.message !== null
      )
        return {
          claimed: false,
          outcome: refused(stored.reason, stored.message),
        }
      throw new Error('A handled Command has no answer.')
    },
    settle: async (commandId, outcome) => {
      const settled = await tx
        .update(handledCommands)
        .set(
          outcome.status === 'accepted'
            ? { outcome: 'accepted' }
            : {
                outcome: 'refused',
                reason: outcome.reason,
                message: outcome.message,
              }
        )
        .where(and(thisCommand(commandId), isNull(handledCommands.outcome)))
        .returning({ commandId: handledCommands.commandId })
      if (settled.length !== 1)
        throw new Error('A Command was settled without a claim.')
    },
  }
}

export const postgresCommandTransaction = (
  athlete: AthleteScope
): CommandTransaction<AthleteScope> => ({
  ledger: postgresCommandLedger(athlete),
  attempt: async (handle) => {
    try {
      return await athlete.tx.transaction(async (savepoint) => {
        const outcome = await handle({ ...athlete, tx: savepoint })
        if (outcome.status === 'refused') throw new Refusal(outcome)
        return outcome
      })
    } catch (error) {
      if (error instanceof Refusal) return error.outcome
      const postgres = postgresErrorOf(error)
      // Even another Athlete's record, which row-level security hides, holds its ID.
      if (postgres !== undefined && isTakenId(postgres))
        return refused(
          COMMAND_REFUSALS.alreadyExists,
          'Something with the same ID is already saved, so this change was not.'
        )
      // Never the error's own words, which can carry SQL and another Athlete's values.
      if (postgres !== undefined && isFromTheCommand(postgres))
        return refused(
          COMMAND_REFUSALS.cannotBeSaved,
          'TrainWise could not save this change as it was made.'
        )
      throw error
    }
  },
})
