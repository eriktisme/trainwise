import type { AuditWhy, SpendCapRaise, SpendCapRefusal } from '@repo/contracts'

import { currentAthlete } from '@/domain/contexts/athletes'
import { raiseSpendCap as raise } from '@/domain/contexts/coaching'
import type { ConsoleConnection } from '@/domain/db/connection'

import { lookAt } from './look'

/**
 * Raises an Athlete's Spend Cap in the transaction of its audit line; null,
 * and neither, when there is no such Athlete. A refused raise keeps its line,
 * since the answer says something of the Athlete's spend.
 */
export const raiseSpendCap = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  asked: SpendCapRaise
): Promise<
  'raised' | 'raised already' | 'synthetic' | SpendCapRefusal | null
> =>
  lookAt(
    connection,
    { ...why, operator, action: 'asked_to_raise_spend_cap', athleteId },
    async (scope) =>
      (await currentAthlete(scope)).synthetic
        ? 'synthetic'
        : raise(scope, asked)
  )
