import type { PainReport, ReportPain } from '@repo/contracts'

import type { PainDraftAnswer } from '@/db/schema'
import { formatLongDay } from '@/format/format'
import {
  AREA_NAMES,
  type PainAdvice,
  painAdvice,
  type PainReported,
} from '@/pain/advice'
import { dateOf, dayOf } from '@/plan/days'

/** What the card for a Pain Report the Coach drafted shows on this phone. */
export type PainDraftView =
  | { readonly state: 'drafted' }
  /** A newer draft that day stands in for it, so one pain is never reported twice. */
  | { readonly state: 'superseded' }
  /** Not reported; `stop` is the advice its answers call for when they rule training out, shown all the same. */
  | { readonly state: 'declined' | 'stale'; readonly stop?: PainAdvice }
  | {
      readonly state: 'reported'
      readonly kept: PainReport
      readonly today: boolean
      readonly line: string
    }

/** "Knee, moderate, you move as usual." */
const toldOf = ({ area, severity, changesMovement }: PainReported) =>
  `${AREA_NAMES[area]}, ${severity}, ${changesMovement ? 'it changes how you move' : 'you move as usual'}.`

const same = (a: PainReported, b: PainReported) =>
  a.area === b.area &&
  a.severity === b.severity &&
  a.changesMovement === b.changesMovement

/**
 * A draft is reported once the Athlete confirmed it here, or once a Pain
 * Report with its ID is on the phone, such as from another phone; the line
 * names what was kept, which another phone may have sent first. Until then
 * it may be sent only on the day it was drafted, since a report says how it
 * hurts now; Not now stays on this phone and can be undone that day.
 */
export const painDraftView = ({
  draft,
  askedAt,
  today,
  answer,
  reports,
  superseded,
}: {
  readonly draft: ReportPain
  /** When the message the Coach drafted it in was sent. */
  readonly askedAt: Date
  /** The phone's today, as YYYY-MM-DD. */
  readonly today: string
  readonly answer: PainDraftAnswer | undefined
  readonly reports: readonly PainReport[]
  readonly superseded: boolean
}): PainDraftView => {
  const found = reports.find(({ id }) => id === draft.id)
  const sent = typeof answer === 'object' ? answer.sent : undefined
  if (found !== undefined || sent !== undefined) {
    const kept = found ?? { ...draft, ...sent, reportedOn: dayOf(askedAt) }
    const on = kept.reportedOn === today
    const line =
      sent !== undefined && !same(sent, kept)
        ? `Already reported: ${toldOf(kept)} If it is worse now, tap Something hurts.`
        : `Reported${on ? '' : ` ${formatLongDay(dateOf(kept.reportedOn))}`}. ${toldOf(kept)}`
    return { state: 'reported', kept, today: on, line }
  }
  const stale = dayOf(askedAt) !== today
  if (!stale && superseded) return { state: 'superseded' }
  if (!stale && answer !== 'declined') return { state: 'drafted' }
  // Its own answers alone, since nothing is reported and no earlier report is weighed with it.
  const advice = painAdvice({ ...draft, reportedOn: today }, [])
  return {
    state: stale ? 'stale' : 'declined',
    ...(advice.stop ? { stop: advice } : {}),
  }
}

/** The drafts a newer one from the same day stands in for, in a Conversation's turns, oldest first. */
export const supersededDrafts = (
  turns: readonly {
    readonly askedAt: Date
    readonly painDrafts: readonly ReportPain[]
  }[]
): ReadonlySet<string> => {
  const drafts = turns.flatMap(({ askedAt, painDrafts }) =>
    painDrafts.map(({ id }) => ({ id, day: dayOf(askedAt) }))
  )
  return new Set(
    drafts
      .filter(({ day }, index) =>
        drafts.slice(index + 1).some((later) => later.day === day)
      )
      .map(({ id }) => id)
  )
}
