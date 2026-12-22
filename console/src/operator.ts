import { headers } from 'vinext/shims/headers'

import { OPERATOR_HEADER } from '../worker/operator-header'

/** The email Access verified for this request, which every call to the backend names. */
export const operator = async (): Promise<string> => {
  // Replaced at build, so a production build holds no way to fall back to it.
  if (import.meta.env.DEV) return 'local@trainwise.dev'
  const email = (await headers()).get(OPERATOR_HEADER)
  if (email === null)
    throw new Error('A page was rendered with no operator checked.')
  return email
}
