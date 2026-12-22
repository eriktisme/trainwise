'use server'

import type { AthletePage, AuditWhy } from '@repo/contracts'

import { whyOf } from '../../../audit/why'
import { backend } from '../../../backend'
import { operator } from '../../../operator'

export type Opened =
  | { readonly status: 'no reason' }
  | { readonly status: 'not found' }
  | {
      readonly status: 'opened'
      readonly why: AuditWhy
      readonly page: AthletePage
    }

/** Opens an Athlete for the reason in the form. A POST, so a page loaded, prefetched or rendered again reads nothing and writes no audit line. */
export const openAthlete = async (
  athleteId: string,
  _before: Opened | null,
  form: FormData
): Promise<Opened> => {
  const why = whyOf(form)
  if (why === undefined) return { status: 'no reason' }
  const page = await backend().athlete(await operator(), why, athleteId)
  return page === null
    ? { status: 'not found' }
    : { status: 'opened', why, page }
}
