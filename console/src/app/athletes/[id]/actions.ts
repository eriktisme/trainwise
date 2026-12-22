'use server'

import type { AuditTab, AuditWhy, ConsoleAthlete } from '@repo/contracts'

import { whyOf } from '../../../audit/why'
import { backend } from '../../../backend'
import { operator } from '../../../operator'

export type Opened =
  | { readonly status: 'no reason' }
  | { readonly status: 'not found' }
  | {
      readonly status: 'opened'
      readonly why: AuditWhy
      readonly athlete: ConsoleAthlete
    }

/** Opens an Athlete for the reason in the form. A POST, so a page loaded, prefetched or rendered again reads nothing and writes no audit line. */
export const openAthlete = async (
  athleteId: string,
  _before: Opened | null,
  form: FormData
): Promise<Opened> => {
  const why = whyOf(form)
  if (why === undefined) return { status: 'no reason' }
  const athlete = await backend().athlete(await operator(), why, athleteId)
  return athlete === null
    ? { status: 'not found' }
    : { status: 'opened', why, athlete }
}

/** Reads one Athlete's audit lines, for the reason they were opened for, adding those older than the ones already shown. */
export const openAuditTab = async (
  athleteId: string,
  why: AuditWhy,
  shown: AuditTab | null
): Promise<AuditTab | null> => {
  const page = await backend().auditLinesOf(
    await operator(),
    why,
    athleteId,
    shown?.older ?? undefined
  )
  if (page === null) return null
  return { lines: [...(shown?.lines ?? []), ...page.lines], older: page.older }
}
