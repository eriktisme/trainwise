import { and, inArray, isNull, lt, or, sql } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'
import { eraserOf } from '@/domain/db/eraser'

import { tickets } from './tables'

/** How long a closed Ticket is kept, and an open one with no Athlete after its last email; the tickets_forget policies hold the same number. */
export const KEEP_CLOSED_MONTHS = 12

/** Deletes the Athlete's Tickets, whose messages go with them. */
export const supportEraser = eraserOf(tickets)

/** Deletes the Tickets no Athlete was found for that came from an address of the User being erased. */
export const eraseTicketsFrom = async (
  { tx }: AthleteScope,
  addresses: readonly string[]
): Promise<void> => {
  if (addresses.length === 0) return
  const senders = addresses.map((address) => address.toLowerCase())
  await tx.execute(
    sql`select set_config('app.erasing_addresses', ${senders.join('\n')}, true)`
  )
  await tx
    .delete(tickets)
    .where(and(isNull(tickets.athleteId), inArray(tickets.sender, senders)))
}

/** Deletes every Ticket kept for that long, and says how many. */
export const forgetOldTickets = async (tx: Transaction): Promise<number> => {
  const before = sql`now() - make_interval(months => ${KEEP_CLOSED_MONTHS})`
  const { rowCount } = await tx
    .delete(tickets)
    .where(
      or(
        lt(tickets.closedAt, before),
        and(
          isNull(tickets.athleteId),
          isNull(tickets.closedAt),
          lt(tickets.lastMailAt, before)
        )
      )
    )
  return rowCount ?? 0
}
