import { errorIdentity } from '@repo/contracts'

import { log } from '@/domain/platform/log'

const TIMEOUT_MS = 10_000

class HeartbeatRefused extends Error {
  override readonly name = 'HeartbeatRefused'

  constructor(readonly status: number) {
    super(`Better Stack answered the heartbeat with ${status}.`)
  }
}

/**
 * Tells Better Stack that a scheduled run completed, called only once it has,
 * so a run that fails or never starts goes quiet and Better Stack emails the owner.
 * The address is a secret, since anyone holding it could keep the heartbeat green; locally there is none.
 * A heartbeat that fails is logged, never thrown, so Better Stack being down never fails the run.
 */
export const beat = async (
  url: string,
  run: 'hourly' | 'nightly'
): Promise<void> => {
  if (url === '') return
  try {
    // A plain GET, as Better Stack's heartbeat guide pings one.
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new HeartbeatRefused(response.status)
    log({ service: 'jobs', event: 'heartbeat sent', outcome: run })
  } catch (error) {
    log({
      service: 'jobs',
      event: 'heartbeat failed',
      outcome: run,
      reason: errorIdentity(error),
    })
  }
}
