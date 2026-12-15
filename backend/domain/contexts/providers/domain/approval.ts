// Long enough to sign in at Intervals.icu or Hevy, short enough that a stolen state soon goes stale.
export const APPROVAL_WINDOW_MS = 10 * 60 * 1000

/** What the sealed state carries, so the API keeps nothing between the two requests. */
export interface Approval {
  readonly athleteId: string
  /** The PKCE code verifier, whose hash went to Intervals.icu as the code challenge. */
  readonly verifier: string
  readonly issuedAt: Date
}

export const isCurrent = (
  approval: Approval,
  athleteId: string,
  now: Date
): boolean => {
  const age = now.getTime() - approval.issuedAt.getTime()
  return (
    approval.athleteId === athleteId && age >= 0 && age <= APPROVAL_WINDOW_MS
  )
}

// Its scheme is the app's, from mobile/app.config.ts.
export const APP_RETURN_URL = 'trainwise://connect-intervals'

// Hevy's screen in the app, where iOS's sign-in sheet closes after connecting it.
export const HEVY_APP_RETURN_URL = 'trainwise://hevy'

const FORWARDED = ['code', 'state', 'error'] as const

// Only the three values the app reads pass, so the return can never send the browser anywhere else.
export const appReturnUrl = (
  query: URLSearchParams,
  to: string = APP_RETURN_URL
): string => {
  const forwarded = new URLSearchParams()
  for (const name of FORWARDED) {
    const value = query.get(name)
    if (value !== null) forwarded.set(name, value)
  }
  const search = forwarded.toString()
  return search === '' ? to : `${to}?${search}`
}
