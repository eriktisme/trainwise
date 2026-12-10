import { verifyWebhook } from '@clerk/backend/webhooks'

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

export type ClerkWebhook =
  | { readonly outcome: 'refused' }
  /** No signing secret, or one not shaped as Clerk's, so no webhook can be checked until someone fixes it. */
  | { readonly outcome: 'misconfigured' }
  /** Signed, but about something TrainWise does not act on. */
  | { readonly outcome: 'ignored' }
  | { readonly outcome: 'user deleted'; readonly userId: string }

/** Carries no part of the secret, so a report of it shows nothing worth keeping. */
export class ClerkWebhookSecretMalformed extends Error {
  constructor() {
    super('The Clerk webhook signing secret is missing or malformed.')
    this.name = 'ClerkWebhookSecretMalformed'
  }
}

// Clerk's signing secrets are whsec_ and then base64, which Svix decodes into the HMAC key.
const SIGNING_SECRET =
  /^whsec_(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/**
 * Reads a webhook Clerk sends through Svix. One whose signature does not match
 * the signing secret, or that was signed more than five minutes from now, is
 * refused, so a captured request cannot be sent again later. A missing or
 * malformed secret is told apart, since it refuses every webhook until fixed.
 */
export const clerkWebhookOf = async (
  request: Request,
  signingSecret: string
): Promise<ClerkWebhook> => {
  if (signingSecret === 'whsec_' || !SIGNING_SECRET.test(signingSecret))
    return { outcome: 'misconfigured' }
  const event = await verifyWebhook(request, { signingSecret }).catch(
    () => undefined
  )
  if (event === undefined) return { outcome: 'refused' }
  if (event.type !== 'user.deleted' || event.data.id === undefined)
    return { outcome: 'ignored' }
  return { outcome: 'user deleted', userId: event.data.id }
}
