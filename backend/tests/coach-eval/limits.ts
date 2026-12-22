/*
 * What keeps a real run within the organisation's rate limits: only a few
 * runs or judge calls in flight at once, and a call Claude turned away as
 * too many, 429, or overloaded, 529, sent again after a wait. The Coach in
 * production keeps the SDK's own retries; these wrap only the eval's calls.
 */

/** How many runs, or judge calls, are in flight at once unless a run says otherwise. */
export const IN_FLIGHT = 4

/** Runs `work` on each item, no more than `most` at once, and settles each as `Promise.allSettled` does, in the items' order. */
export const pooled = async <T, R>(
  items: readonly T[],
  most: number,
  work: (item: T) => Promise<R>
): Promise<PromiseSettledResult<R>[]> => {
  const settled = new Array<PromiseSettledResult<R>>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next
      next += 1
      settled[i] = await work(items[i] as T).then(
        (value) => ({ status: 'fulfilled', value }),
        (reason: unknown) => ({ status: 'rejected', reason })
      )
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, most), items.length) }, worker)
  )
  return settled
}

/** Reads a whole number of at least 1 from a flag, such as --concurrency 4. */
export const inFlightOf = (flag: string): number => {
  const most = Number(flag)
  if (!Number.isInteger(most) || most < 1)
    throw new Error(`--concurrency takes a whole number from 1, not "${flag}".`)
  return most
}

// Too many requests, and overloaded.
const TURNED_AWAY: ReadonlySet<number> = new Set([429, 529])

const ATTEMPTS = 6
const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 60_000

// What the response asks to wait, in milliseconds, or undefined when it says nothing that can be read.
const askedWaitOf = (headers: Headers): number | undefined => {
  const ms = Number(headers.get('retry-after-ms') ?? Number.NaN)
  if (Number.isFinite(ms) && ms >= 0) return ms
  const after = headers.get('retry-after')
  if (after === null) return undefined
  const seconds = Number(after)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const at = Date.parse(after)
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now())
}

// Resolves after `ms`, or rejects as soon as the call is aborted, so a turn's deadline still ends the wait.
const waitFor = (ms: number, signal: AbortSignal | null | undefined) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    const stop = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', stop, { once: true })
  })

/**
 * A `fetch` that sends a call again when Claude answers 429 or 529: after
 * the wait its retry-after header asks, else one that doubles from 2 s, with
 * a little jitter so calls turned away together do not all return together.
 * The last answer goes back as it came, so the SDK reports the fault.
 */
export const retrying =
  (
    fetch: typeof globalThis.fetch,
    {
      attempts = ATTEMPTS,
      firstWaitMs = FIRST_WAIT_MS,
      turnedAway = () => {},
    }: {
      readonly attempts?: number
      readonly firstWaitMs?: number
      /** Called on each 429 or 529, so a turn knows its time went partly to waiting. */
      readonly turnedAway?: () => void
    } = {}
  ): typeof globalThis.fetch =>
  async (url, init) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await fetch(url, init)
      if (!TURNED_AWAY.has(response.status)) return response
      turnedAway()
      if (attempt >= attempts) return response
      // Read and dropped, so the connection is freed.
      await response.body?.cancel()
      const backoff = firstWaitMs * 2 ** (attempt - 1)
      const wait = Math.min(
        LONGEST_WAIT_MS,
        (askedWaitOf(response.headers) ?? backoff) * (1 + Math.random() / 5)
      )
      await waitFor(wait, init?.signal)
    }
  }
