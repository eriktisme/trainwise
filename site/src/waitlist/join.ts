import { ClerkWaitlistEntry, WaitlistRequest, type JoinResult } from './schema'

export interface Clerk {
  /** Clerk's Backend API, https://api.clerk.com in production and the fake Clerk locally. */
  readonly url: string
  readonly secretKey: string
}

const log = (entry: Record<string, unknown>): void => {
  // oxlint-disable-next-line no-console -- console is how a Worker writes a log line.
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }))
}

/**
 * Adds an address to Clerk's waitlist. Clerk returns the existing entry for
 * an address it already has, so joining twice reads the same as joining once,
 * and the form never reveals who is on the list.
 */
export const joinWaitlist = async (
  request: unknown,
  clerk: Clerk
): Promise<JoinResult> => {
  const parsed = WaitlistRequest.safeParse(request)
  if (!parsed.success) return 'invalid'
  if (clerk.url === '' || clerk.secretKey === '') {
    log({ level: 'error', event: 'waitlist_unconfigured' })
    return 'failed'
  }
  try {
    const response = await fetch(`${clerk.url}/v1/waitlist_entries`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clerk.secretKey}`,
        'Content-Type': 'application/json',
      },
      // No email from Clerk on joining: the form promises only the invite.
      body: JSON.stringify({
        email_address: parsed.data.email,
        notify: false,
      }),
    })
    // Clerk would not take an address our own check let through.
    if (response.status === 422) return 'invalid'
    const entry = ClerkWaitlistEntry.safeParse(
      response.ok ? await response.json() : undefined
    )
    if (entry.success) return 'joined'
    log({ level: 'error', event: 'waitlist_refused', status: response.status })
    return 'failed'
  } catch (error) {
    log({
      level: 'error',
      event: 'waitlist_unreachable',
      error: error instanceof Error ? error.name : 'unknown',
    })
    return 'failed'
  }
}
