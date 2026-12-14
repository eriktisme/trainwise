import type { PainDraftAnswer } from '@/db/schema'
import { dayOf } from '@/plan/days'

/** Where a Pain Report the Coach drafted stands on this phone. */
export type PainDraftState = 'drafted' | 'reported' | 'declined' | 'stale'

/**
 * A draft is reported once the Athlete confirmed it here, or once a Pain
 * Report with its ID is on the phone, such as from another phone. Until then
 * it may be sent only on the day it was drafted, since a report says how it
 * hurts now; Not now stays on this phone and can be undone that day.
 */
export const painDraftState = ({
  painId,
  askedAt,
  today,
  answer,
  reportedIds,
}: {
  readonly painId: string
  /** When the message the Coach drafted it in was sent. */
  readonly askedAt: Date
  /** The phone's today, as YYYY-MM-DD. */
  readonly today: string
  readonly answer: PainDraftAnswer | undefined
  readonly reportedIds: ReadonlySet<string>
}): PainDraftState => {
  if (answer === 'reported' || reportedIds.has(painId)) return 'reported'
  if (dayOf(askedAt) !== today) return 'stale'
  return answer === 'declined' ? 'declined' : 'drafted'
}
