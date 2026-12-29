import type { ConsoleAthlete, ConsoleSearch } from '@repo/contracts'

import type { Looked } from '@/domain/db/connection'
import type { ClerkLookup } from '@/domain/platform/clerk'

import { readSearchQuery } from './search-query'

export interface SearchPorts {
  readonly userByEmail: (
    email: string
  ) => Promise<Exclude<ClerkLookup, { readonly outcome: 'refused' }>>
  /** Reads the Athlete and writes the search's audit line in one transaction; undefined, and no line, when there is none. */
  readonly look: (who: Looked) => Promise<ConsoleAthlete | undefined>
  readonly isTicket: (ticketNumber: number) => Promise<boolean>
  /** Writes the audit line of a search that found no one, but perhaps a Ticket, or that Clerk could not settle. */
  readonly foundNoOne: () => Promise<void>
}

/** Finds the one Athlete the operator named in full, and writes one audit line whatever Clerk answers; text that names no one in full looks no one up and writes none. */
export const searchAthlete = async (
  ports: SearchPorts,
  typed: string
): Promise<ConsoleSearch> => {
  const none = async (
    outcome: 'not found' | 'unavailable'
  ): Promise<ConsoleSearch> => {
    await ports.foundNoOne()
    return { outcome }
  }
  const query = readSearchQuery(typed)
  if (query.kind === 'other') return { outcome: 'not a query' }
  if (query.kind === 'ticket') {
    if (!(await ports.isTicket(query.ticketNumber))) return none('not found')
    await ports.foundNoOne()
    return { outcome: 'ticket', ticketNumber: query.ticketNumber }
  }
  let who: Looked | undefined
  if (query.kind === 'athlete') who = { athleteId: query.athleteId }
  if (query.kind === 'email') {
    const user = await ports
      .userByEmail(query.email)
      .catch(async (error: unknown) => {
        await ports.foundNoOne()
        throw error
      })
    if (user.outcome === 'unavailable') return none('unavailable')
    if (user.outcome === 'found') who = { userId: user.userId }
  }
  const athlete = who && (await ports.look(who))
  return athlete === undefined
    ? none('not found')
    : { outcome: 'found', athlete }
}
