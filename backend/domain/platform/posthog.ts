export interface PostHogSettings {
  /** https://eu.posthog.com deployed, PostHog's private API; a fake one in every test. */
  readonly apiUrl: string
  readonly projectId: string
  /** A personal API key with only `person:write`; empty locally, which skips the call. */
  readonly personalApiKey: string
}

const TIMEOUT_MS = 10_000

// PostHog gave no Retry-After, so erasing is tried again after a minute.
const RETRY_AFTER_SECONDS = 60

export type PostHogDeletion =
  | { readonly outcome: 'deleted' | 'skipped' }
  /** Worth trying again: PostHog was unreachable, busy or failing. */
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds: number }

/** PostHog refused TrainWise itself, such as a revoked key; carries only the status, so a report of it names no one. */
export class PostHogRefused extends Error {
  readonly status: number

  constructor(status: number) {
    super('PostHog refused to delete a person.')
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
  if (response === undefined)
    return { outcome: 'unavailable', retryAfterSeconds: RETRY_AFTER_SECONDS }
  if (response.ok) return { outcome: 'deleted' }
  if (response.status === 429 || response.status >= 500)
    return { outcome: 'unavailable', retryAfterSeconds: retryAfterOf(response) }
  throw new PostHogRefused(response.status)
}
