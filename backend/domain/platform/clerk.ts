import { verifyWebhook } from '@clerk/backend/webhooks'
import { z } from 'zod'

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
    super('Clerk refused TrainWise.')
    this.name = 'ClerkRefused'
    this.status = status
  }
}

/** Opening either User would be a guess, so it is a fault for someone to look into at Clerk. */
export class ClerkEmailShared extends Error {
  constructor() {
    super('Clerk has more than one User with one verified address.')
    this.name = 'ClerkEmailShared'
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

export type ClerkLookup =
  | { readonly outcome: 'found'; readonly userId: string }
  | { readonly outcome: 'no user' }
  | { readonly outcome: 'unavailable' }
  /** Clerk refused TrainWise itself, such as a revoked key; it says nothing about whether the User exists. */
  | { readonly outcome: 'refused'; readonly status: number }

const ClerkUser = z.object({
  id: z.string(),
  primary_email_address_id: z.string().nullish(),
  email_addresses: z.array(
    z.object({
      id: z.string().nullish(),
      email_address: z.string(),
      verification: z.object({ status: z.string() }).nullish(),
    })
  ),
})

const Users = z.array(ClerkUser)

/**
 * The User who has proved this address theirs, primary or secondary, in any
 * case. An unverified address finds no one: anyone can add one they do not
 * own, and it would open their account in the real owner's name.
 */
export const findClerkUserByEmail = async (
  settings: ClerkSettings,
  email: string,
  fetcher: typeof fetch = fetch
): Promise<ClerkLookup> => {
  if (settings.apiUrl === '' || settings.secretKey === '')
    throw new Error('Clerk is not configured for this Worker.')
  const wanted = email.toLowerCase()
  const url = new URL('/v1/users', settings.apiUrl)
  // Clerk does not say whether its exact match minds case, so it gets the address both ways.
  for (const address of new Set([email, wanted]))
    url.searchParams.append('email_address', address)
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${settings.secretKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined)
  if (response === undefined) return { outcome: 'unavailable' }
  if (!response.ok)
    return response.status === 429 || response.status >= 500
      ? { outcome: 'unavailable' }
      : { outcome: 'refused', status: response.status }
  const users = Users.safeParse(await response.json().catch(() => undefined))
  if (!users.success) return { outcome: 'unavailable' }
  const owners = users.data.filter((user) =>
    user.email_addresses.some(
      (address) =>
        address.email_address.toLowerCase() === wanted &&
        address.verification?.status === 'verified'
    )
  )
  if (owners.length > 1) throw new ClerkEmailShared()
  const [owner] = owners
  return owner === undefined
    ? { outcome: 'no user' }
    : { outcome: 'found', userId: owner.id }
}

export type ClerkAddresses =
  | { readonly outcome: 'found'; readonly addresses: readonly string[] }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }
  | { readonly outcome: 'refused'; readonly status: number }

/** Every address the User has proved theirs, in lower case; none for a User Clerk does not have. */
export const verifiedAddressesOf = async (
  settings: ClerkSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<ClerkAddresses> => {
  const found = await emailsOf(settings, userId, fetcher)
  return found.outcome === 'found'
    ? { outcome: 'found', addresses: found.verified }
    : found
}

/** The User's primary address, if they have proved it theirs: where Clerk itself writes to them. */
export const primaryAddressOf = async (
  settings: ClerkSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<
  | { readonly outcome: 'found'; readonly address: string | null }
  | Extract<ClerkAddresses, { outcome: 'unavailable' | 'refused' }>
> => {
  const user = await getFromClerk(
    settings,
    `/v1/users/${encodeURIComponent(userId)}`,
    ClerkUser,
    fetcher
  )
  if (user.outcome === 'refused' && user.status === 404)
    return { outcome: 'found', address: null }
  if (user.outcome !== 'got') return user
  const { primary_email_address_id: primary, email_addresses } = user.body
  const address = email_addresses.find(
    ({ id, verification }) =>
      id != null && id === primary && verification?.status === 'verified'
  )
  return { outcome: 'found', address: address?.email_address ?? null }
}

export type WaitlistLookup =
  | { readonly outcome: 'on waitlist' }
  | { readonly outcome: 'not on waitlist' }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }
  | { readonly outcome: 'refused'; readonly status: number }

const WaitlistEntries = z.object({
  data: z.array(
    z.object({ email_address: z.string(), created_at: z.number() })
  ),
})

// The most Clerk answers in one page.
const WAITLIST_PAGE = 500

const getFromClerk = async <T>(
  settings: ClerkSettings,
  path: string,
  shape: z.ZodType<T>,
  fetcher: typeof fetch
): Promise<
  | { readonly outcome: 'got'; readonly body: T }
  | Extract<WaitlistLookup, { outcome: 'unavailable' | 'refused' }>
> => {
  const response = await fetcher(new URL(path, settings.apiUrl), {
    headers: { Authorization: `Bearer ${settings.secretKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined)
  if (response === undefined) return { outcome: 'unavailable' }
  if (response.status === 429 || response.status >= 500)
    return { outcome: 'unavailable', retryAfterSeconds: retryAfterOf(response) }
  if (!response.ok) return { outcome: 'refused', status: response.status }
  const body = shape.safeParse(await response.json().catch(() => undefined))
  return body.success
    ? { outcome: 'got', body: body.data }
    : { outcome: 'unavailable' }
}

/**
 * Whether the User joined the waitlist before `closedAt`, when there is one,
 * with an address they have proved theirs. Both are read from Clerk, so
 * TrainWise keeps no email. A User Clerk does not have is not on it.
 */
export const isOnWaitlist = async (
  settings: ClerkSettings,
  userId: string,
  closedAt: Date | null,
  fetcher: typeof fetch = fetch
): Promise<WaitlistLookup> => {
  if (settings.apiUrl === '' || settings.secretKey === '')
    throw new Error('Clerk is not configured for this Worker.')
  const user = await getFromClerk(
    settings,
    `/v1/users/${encodeURIComponent(userId)}`,
    ClerkUser,
    fetcher
  )
  if (user.outcome === 'refused' && user.status === 404)
    return { outcome: 'not on waitlist' }
  if (user.outcome !== 'got') return user
  for (const { email_address: address, verification } of user.body
    .email_addresses) {
    if (verification?.status !== 'verified') continue
    const wanted = address.toLowerCase()
    const query = new URLSearchParams({
      query: wanted,
      limit: String(WAITLIST_PAGE),
    })
    const entries = await getFromClerk(
      settings,
      `/v1/waitlist_entries?${query.toString()}`,
      WaitlistEntries,
      fetcher
    )
    if (entries.outcome !== 'got') return entries
    // Clerk does not say its filter matches the whole address, so it is compared here.
    const joined = entries.body.data.some(
      (entry) =>
        entry.email_address.toLowerCase() === wanted &&
        (closedAt === null || entry.created_at < closedAt.getTime())
    )
    if (joined) return { outcome: 'on waitlist' }
  }
  return { outcome: 'not on waitlist' }
}

export type ClerkEmails =
  | {
      readonly outcome: 'found'
      /** Every address, as Clerk holds it. */
      readonly emails: readonly string[]
      /** Those the User has proved theirs, in lower case, as a Ticket keeps its sender. */
      readonly verified: readonly string[]
    }
  | Extract<WaitlistLookup, { outcome: 'unavailable' | 'refused' }>

/** The User's addresses at Clerk, which alone keeps them; none for a User Clerk does not have. */
export const emailsOf = async (
  settings: ClerkSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<ClerkEmails> => {
  if (settings.apiUrl === '' || settings.secretKey === '')
    throw new Error('Clerk is not configured for this Worker.')
  const user = await getFromClerk(
    settings,
    `/v1/users/${encodeURIComponent(userId)}`,
    ClerkUser,
    fetcher
  )
  if (user.outcome === 'refused' && user.status === 404)
    return { outcome: 'found', emails: [], verified: [] }
  if (user.outcome !== 'got') return user
  return {
    outcome: 'found',
    emails: user.body.email_addresses.map(({ email_address }) => email_address),
    verified: user.body.email_addresses
      .filter(({ verification }) => verification?.status === 'verified')
      .map((address) => address.email_address.trim().toLowerCase()),
  }
}

export type ClerkWebhook =
  | { readonly outcome: 'refused' }
  /** No signing secret, or one not shaped as Clerk's, so no webhook can be checked until someone fixes it. */
  | { readonly outcome: 'misconfigured' }
  /** Signed, but about something TrainWise does not act on. */
  | { readonly outcome: 'ignored' }
  | { readonly outcome: 'user deleted'; readonly userId: string }
  | {
      readonly outcome: 'signed in'
      readonly userId: string
      readonly at: Date
    }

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
  if (event.type === 'session.created') {
    // An operator signed in as the User from Clerk's dashboard, not the User themselves.
    if (event.data.actor != null) return { outcome: 'ignored' }
    return {
      outcome: 'signed in',
      userId: event.data.user_id,
      at: new Date(event.data.created_at),
    }
  }
  if (event.type !== 'user.deleted' || event.data.id === undefined)
    return { outcome: 'ignored' }
  return { outcome: 'user deleted', userId: event.data.id }
}
