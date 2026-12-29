import type { AuditAction, AuditWhy, DoneAgain } from '@repo/contracts'

import { currentAthlete } from '@/domain/contexts/athletes'
import type { ConsoleConnection } from '@/domain/db/connection'
import { messageIdFor, type MessageType, recordMessage } from '@/domain/outbox'

import { lookAt } from './look'

/** The job that does each again, the same one the nightly run asks for. */
const JOBS: Readonly<
  Record<
    DoneAgain,
    { readonly type: MessageType; readonly action: AuditAction }
  >
> = {
  activities: { type: 'catch up activities', action: 'asked_for_activities' },
  delivery: { type: 'deliver workouts', action: 'asked_for_delivery' },
  access: { type: 'read entitlement', action: 'asked_for_access' },
}

const MINUTE_MS = 60_000

/**
 * Queues the job in the transaction of its audit line; null, and neither,
 * when there is no such Athlete. A Synthetic Athlete keeps the line but gets
 * no job, since no job acts for one. Asked twice within a minute, the second
 * finds the first one's message.
 */
export const askAgain = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  what: DoneAgain,
  now = new Date()
): Promise<
  | { readonly messageId: string; readonly alreadyAsked: boolean }
  | 'synthetic'
  | null
> => {
  const { type, action } = JOBS[what]
  return lookAt(
    connection,
    { ...why, operator, action, athleteId },
    async (scope) => {
      if ((await currentAthlete(scope)).synthetic) return 'synthetic'
      const minute = Math.floor(now.getTime() / MINUTE_MS)
      const messageId = messageIdFor(`console:${type}:${athleteId}:${minute}`)
      const isNew = await recordMessage(
        // The caller relays it, since it also waits for it.
        { ...scope, relayAfterCommit: () => {} },
        { type, payload: {}, id: messageId }
      )
      return { messageId, alreadyAsked: !isNew }
    }
  )
}
