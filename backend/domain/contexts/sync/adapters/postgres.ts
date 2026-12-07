import { COMMAND_REFUSALS } from '@repo/contracts'
import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { type CommandOutcome, refused } from '../domain/command'
import type { CommandLedger, CommandTransaction } from '../app/ports'
import { handledCommands } from './tables'

const UNIQUE_VIOLATION = '23505'

const isUniqueViolation = (error: unknown): boolean => {
  for (let cause = error; cause instanceof Error; cause = cause.cause)
    if (Reflect.get(cause, 'code') === UNIQUE_VIOLATION) return true
  return false
}

// Thrown only to roll a refused handler's writes back to its savepoint.
class Refusal extends Error {
  constructor(readonly outcome: CommandOutcome) {
    super('The Command was refused.')
    this.name = 'Refusal'
  }
}

const postgresCommandLedger = ({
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
      await tx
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
        .where(thisCommand(commandId))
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
      // Even another Athlete's record, which row-level security hides, holds its ID.
      if (isUniqueViolation(error))
        return refused(
          COMMAND_REFUSALS.alreadyExists,
          'Something with the same ID is already saved, so this change was not.'
        )
      throw error
    }
  },
})
