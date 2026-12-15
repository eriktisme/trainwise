// iOS's sign-in sheet closes once the API sends it to this link.
export const RETURN_URL = 'trainwise://connect-intervals'

// The same for Hevy, whose return the API sends to its screen.
export const HEVY_RETURN_URL = 'trainwise://hevy'

/** Why the Athlete is not connected yet, which the connect screen explains. */
export type NotConnected = 'cancelled' | 'declined' | 'failed'

export type Approval =
  | {
      readonly outcome: 'approved'
      readonly code: string
      readonly state: string
    }
  | { readonly outcome: NotConnected }

/** What the sign-in sheet came back with, from expo-web-browser's result. */
export const approvalOf = (result: {
  readonly type: string
  readonly url?: string
}): Approval => {
  if (result.type !== 'success' || result.url === undefined)
    return { outcome: 'cancelled' }
  const query = new URL(result.url).searchParams
  const error = query.get('error')
  if (error === 'access_denied') return { outcome: 'declined' }
  const code = query.get('code')
  const state = query.get('state')
  if (error !== null || code === null || state === null)
    return { outcome: 'failed' }
  return { outcome: 'approved', code, state }
}
