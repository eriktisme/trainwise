'use server'

import type { Ticket, TicketMove, TicketState } from '@repo/contracts'

import { backend } from '../../../backend'
import { operator } from '../../../operator'

export type OpenedTicket =
  | { readonly status: 'not found' }
  | { readonly status: 'failed' }
  | { readonly status: 'opened'; readonly ticket: Ticket }

/** Opens a Ticket. A POST, so a page loaded, prefetched or rendered again reads nothing and writes no audit line. */
export const openTicket = async (number: number): Promise<OpenedTicket> => {
  const ticket = await backend().ticket(await operator(), number)
  return ticket === null
    ? { status: 'not found' }
    : { status: 'opened', ticket }
}

export const moveTicket = async (
  number: number,
  to: TicketMove
): Promise<TicketState | null> =>
  backend().moveTicket(await operator(), number, to)
