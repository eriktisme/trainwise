import { Insight as PhoneInsight } from '@repo/contracts'

import { type Insight, toneOf } from '@/domain/contexts/coaching'
import { log } from '@/domain/platform/log'

/** Each open Insight as the phone keeps it. */
export const insightsForPhone = (
  insights: readonly Insight[]
): PhoneInsight[] =>
  insights.flatMap(({ id, kind, reason, suggests, raisedOn }) => {
    const parsed = PhoneInsight.safeParse({
      id,
      kind,
      reason,
      suggests,
      raisedOn,
      ...toneOf(kind),
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent.
    log({
      service: 'api',
      event: 'insight not sent',
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
