export interface ClerkSettings {
  /** https://api.clerk.com deployed; a fake one in every test and, by default, locally. */
  readonly apiUrl: string
  readonly secretKey: string
}

const TIMEOUT_MS = 10_000

export type ClerkDeletion =
  | { readonly outcome: 'deleted' }
  /** Worth trying again: Clerk was unreachable, busy or failing. */
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }
  /** Clerk refused TrainWise itself, such as a revoked key; trying again changes nothing until someone fixes it. */
  | { readonly outcome: 'refused'; readonly status: number }

/** Carries only the status, so a report of it names no one. */
export class ClerkRefused extends Error {
  readonly status: number

  constructor(status: number) {
    super('Clerk refused to delete a User.')
    this.name = 'ClerkRefused'
    this.status = status
  }
}

const retryAfterOf = (response: Response): number | undefined => {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isInteger(seconds) && seconds > 0 ? seconds : undefined
}

/**
 * Deletes the User at Clerk through its Backend API, which signs them out
 * everywhere and keeps them from signing in again. A User Clerk no longer
 * has counts as deleted, so a retry finishes.
 */
export const deleteClerkUser = async (
  settings: ClerkSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<ClerkDeletion> => {
  if (settings.apiUrl === '' || settings.secretKey === '')
    throw new Error('Clerk is not configured for this Worker.')
  const response = await fetcher(
    new URL(`/v1/users/${encodeURIComponent(userId)}`, settings.apiUrl),
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${settings.secretKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch(() => undefined)
  if (response === undefined) return { outcome: 'unavailable' }
  if (response.ok || response.status === 404) return { outcome: 'deleted' }
  if (response.status === 429 || response.status >= 500)
    return { outcome: 'unavailable', retryAfterSeconds: retryAfterOf(response) }
  return { outcome: 'refused', status: response.status }
}
