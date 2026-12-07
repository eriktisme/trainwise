export interface ClerkSettings {
  /** https://api.clerk.com deployed; a fake one in every test and, by default, locally. */
  readonly apiUrl: string
  readonly secretKey: string
}

const TIMEOUT_MS = 10_000

/**
 * Deletes the User at Clerk through its Backend API, which signs them out
 * everywhere and keeps them from signing in again. A User Clerk no longer
 * has counts as deleted, so a retry finishes; anything else is `unavailable`.
 */
export const deleteClerkUser = async (
  settings: ClerkSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<'deleted' | 'unavailable'> => {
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
  return response !== undefined && (response.ok || response.status === 404)
    ? 'deleted'
    : 'unavailable'
}
