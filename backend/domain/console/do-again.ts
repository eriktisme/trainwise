import type { AuditAction, AuditWhy, DoneAgain } from '@repo/contracts'

import { currentAthlete } from '@/domain/contexts/athletes'
import type { ConsoleConnection } from '@/domain/db/connection'
import { messageIdFor, type MessageType, recordMessage } from '@/domain/outbox'

import { lookAt } from './look'

/** The jobs that do each again, the same ones the nightly run asks for. */
const JOBS: Readonly<
  Record<
    DoneAgain,
    { readonly types: readonly MessageType[]; readonly action: AuditAction }
  >
> = {
  activities: {
    // Syncing matches again only what changed at the Provider, never what is stored already.
    types: ['catch up activities', 'match activities'],
    action: 'asked_for_activities',
  },
  delivery: { types: ['deliver workouts'], action: 'asked_for_delivery' },
  access: { types: ['read entitlement'], action: 'asked_for_access' },
}

const MINUTE_MS = 60_000

/**
 * Queues the jobs in the transaction of its audit line; null, and neither,
 * when there is no such Athlete. A Synthetic Athlete keeps the line but gets
 * no job, since no job acts for one. Asked twice within a minute, the second
 * finds the first one's messages.
 */
export const askAgain = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  what: DoneAgain,
  now = new Date()
): Promise<
  | { readonly messageIds: readonly string[]; readonly alreadyAsked: boolean }
  | 'synthetic'
  | null
> => {
  const { types, action } = JOBS[what]
  return lookAt(
    connection,
    { ...why, operator, action, athleteId },
    async (scope) => {
      if ((await currentAthlete(scope)).synthetic) return 'synthetic'
      const minute = Math.floor(now.getTime() / MINUTE_MS)
      const messageIds: string[] = []
      let alreadyAsked = true
      for (const type of types) {
        const id = messageIdFor(`console:${type}:${athleteId}:${minute}`)
        const isNew = await recordMessage(
          // The caller relays it, since it also waits for it.
          { ...scope, relayAfterCommit: () => {} },
          { type, payload: {}, id }
        )
        if (isNew) alreadyAsked = false
        messageIds.push(id)
      }
      return { messageIds, alreadyAsked }
    }
  )
}
