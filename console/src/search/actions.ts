'use server'

import type { ConsoleSearch } from '@repo/contracts'

import { whyOf } from '../audit/why'
import { backend } from '../backend'
import { operator } from '../operator'

export type SearchAnswer = ConsoleSearch | { readonly outcome: 'no reason' }

/** Searches for one Athlete. A POST, so the email is in its body and in no URL, log or browser history. */
export const search = async (form: FormData): Promise<SearchAnswer> => {
  const why = whyOf(form)
  const query = form.get('query')
  if (why === undefined || typeof query !== 'string')
    return { outcome: 'no reason' }
  return backend().search(await operator(), why, query)
}
