export interface PostHogSettings {
  /** https://eu.posthog.com deployed, PostHog's private API; a fake one in every test. */
  readonly apiUrl: string
  readonly projectId: string
  /** A personal API key with only `person:write`; empty locally, which skips the call. */
  readonly personalApiKey: string
  /** https://eu.i.posthog.com deployed, where events are sent; a fake one in every test. */
  readonly captureUrl: string
  /** The project's API key, the app's own, which may only send events; empty locally, which skips the call. */
  readonly projectKey: string
}

const TIMEOUT_MS = 10_000

// PostHog gave no Retry-After, so the call is tried again after a minute.
const RETRY_AFTER_SECONDS = 60

/** Worth trying again: PostHog was unreachable, busy or failing. */
export interface PostHogUnavailable {
  readonly outcome: 'unavailable'
  readonly retryAfterSeconds: number
}

export type PostHogDeletion =
  | { readonly outcome: 'deleted' | 'skipped' }
  | PostHogUnavailable

export type PostHogCapture =
  | { readonly outcome: 'sent' | 'skipped' }
  | PostHogUnavailable

/** PostHog refused TrainWise itself, such as a revoked key; carries only the status, so a report of it names no one. */
export class PostHogRefused extends Error {
  readonly status: number

  constructor(status: number) {
    super('PostHog refused a call.')
    this.name = 'PostHogRefused'
    this.status = status
  }
}

const retryAfterOf = (response: Response): number => {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isInteger(seconds) && seconds > 0
    ? seconds
    : RETRY_AFTER_SECONDS
}

// The outcome of a call that reached PostHog or not, throwing on a refusal no retry fixes.
const outcomeOf = <T extends string>(
  response: Response | undefined,
  done: T
): { readonly outcome: T } | PostHogUnavailable => {
  if (response === undefined)
    return { outcome: 'unavailable', retryAfterSeconds: RETRY_AFTER_SECONDS }
  if (response.ok) return { outcome: done }
  if (response.status === 429 || response.status >= 500)
    return { outcome: 'unavailable', retryAfterSeconds: retryAfterOf(response) }
  throw new PostHogRefused(response.status)
}

/**
 * Deletes the PostHog person the app's events were tied to, by the User's
 * Clerk ID, with every event they sent. PostHog queues the deletion and
 * answers the same for a person it never had, so a retry finishes. A
 * refusal of TrainWise itself throws, since no retry fixes it.
 */
export const deletePostHogPerson = async (
  settings: PostHogSettings,
  userId: string,
  fetcher: typeof fetch = fetch
): Promise<PostHogDeletion> => {
  if (settings.personalApiKey === '') return { outcome: 'skipped' }
  const response = await fetcher(
    new URL(
      `/api/projects/${encodeURIComponent(settings.projectId)}/persons/bulk_delete/`,
      settings.apiUrl
    ),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.personalApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ distinct_ids: [userId], delete_events: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch(() => undefined)
  return outcomeOf(response, 'deleted')
}

/** One event the server sends about an Athlete, under the user ID `trackedUserOf` answered. */
export interface PostHogEvent {
  readonly event: string
  readonly distinctId: string
  /** The same for every try of one event, so PostHog keeps one however often it arrives. */
  readonly uuid: string
  readonly timestamp: Date
  readonly properties: Readonly<Record<string, string | number | boolean>>
}

/**
 * Sends PostHog one event, as the app's events are sent, tied to the same
 * person. GeoIP is off, as on the phone, so the Worker's address never
 * gives the person a location. A refusal of TrainWise itself throws.
 */
export const capturePostHogEvent = async (
  settings: PostHogSettings,
  event: PostHogEvent,
  fetcher: typeof fetch = fetch
): Promise<PostHogCapture> => {
  if (settings.projectKey === '') return { outcome: 'skipped' }
  const response = await fetcher(new URL('/i/v0/e/', settings.captureUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: settings.projectKey,
      event: event.event,
      distinct_id: event.distinctId,
      uuid: event.uuid,
      timestamp: event.timestamp.toISOString(),
      properties: { ...event.properties, $geoip_disable: true },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined)
  return outcomeOf(response, 'sent')
}
