/** Thrown by a handler for a failure that passes, such as a rate limit, so the queue tries again later without alerting. */
export class RetryLater extends Error {
  override readonly name = 'RetryLater'

  constructor(
    readonly code: string,
    /** How long the Provider asked to wait, if it said. */
    readonly retryAfterSeconds?: number
  ) {
    super(code)
  }
}

// The queue delays a retry by at most 12 hours.
const MAX_DELAY_SECONDS = 12 * 60 * 60
const MIN_DELAY_SECONDS = 30
const MAX_BACKOFF_SECONDS = 60 * 60

/** Tries for a failure that is not passing, such as a bug, before it is set aside as dead and alerts. */
export const ORDINARY_TRIES = 4

/** What to do with a message whose delivery threw, on its `attempts`th try. */
export const afterFailure = (
  error: unknown,
  attempts: number
):
  | { readonly then: 'retry'; readonly delaySeconds: number }
  | { readonly then: 'set aside' } => {
  if (error instanceof RetryLater)
    return {
      then: 'retry',
      delaySeconds: retryDelaySeconds(attempts, error.retryAfterSeconds),
    }
  // Soon, since a database blip passes in seconds; the queue's own long run of retries is for RetryLater.
  return attempts >= ORDINARY_TRIES
    ? { then: 'set aside' }
    : { then: 'retry', delaySeconds: 1 }
}

/**
 * How long to wait before the next try: what the Provider asked for, or
 * else a backoff that doubles from a minute up to an hour. Never zero, so a
 * rate limit is never met with another request at once.
 */
export const retryDelaySeconds = (
  attempts: number,
  retryAfterSeconds?: number
): number => {
  const wanted =
    retryAfterSeconds ??
    Math.min(60 * 2 ** Math.max(0, attempts - 1), MAX_BACKOFF_SECONDS)
  return Math.min(Math.max(wanted, MIN_DELAY_SECONDS), MAX_DELAY_SECONDS)
}

/** Runs `work`, and once more if it throws, handing `failedOnce` the first failure so it can say why. */
export const tryTwice = async <T>(
  work: () => Promise<T>,
  failedOnce: (error: unknown) => void
): Promise<T> => {
  try {
    return await work()
  } catch (error) {
    failedOnce(error)
    return work()
  }
}
