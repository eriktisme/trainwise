import { RaceResult } from '@repo/contracts'

import type { Insight } from '@/domain/contexts/coaching'
import { log } from '@/domain/platform/log'

/**
 * How each race went, from its race recap, as the phone keeps it: one for
 * each Goal Event, the newest recap winning.
 */
export const racesForPhone = (recaps: readonly Insight[]): RaceResult[] => {
  const races = new Map<string, RaceResult>()
  for (const { reason } of recaps) {
    const { params } = reason
    const parsed = RaceResult.safeParse({
      goalEventId: params.goalEvent,
      resultSeconds: params.resultSeconds,
      forecast:
        params.likelySeconds === undefined
          ? null
          : {
              fastestSeconds: params.fastestSeconds,
              likelySeconds: params.likelySeconds,
              slowestSeconds: params.slowestSeconds,
            },
    })
    if (parsed.success) races.set(parsed.data.goalEventId, parsed.data)
    // One the phone could not read would stop every Update it is in, so it is never sent.
    else
      log({
        service: 'api',
        event: 'race not sent',
        reason: parsed.error.issues
          .slice(0, 3)
          .map(({ path }) => path.join('.'))
          .join(' '),
      })
  }
  return [...races.values()]
}
