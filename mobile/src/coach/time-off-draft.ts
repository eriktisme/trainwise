import type { Interruption } from '@repo/contracts'

import { CANNOT_REACH } from '@/api/no-answer'
import { gotNoAnswer, type NoAnswer } from '@/api/status'
import type { TimeOffDraftAnswer } from '@/db/schema'

/** What the card for time off the Coach drafted shows on this phone. */
export type TimeOffDraftView =
  | { readonly state: 'drafted' | 'declined' }
  /** Its last day has passed with nothing added, so adding it would change no plan. */
  | { readonly state: 'over' }
  /** Added, here with the Draft it asked for, or from another phone, whose Draft this phone does not know. */
  | { readonly state: 'added'; readonly draftId: string | undefined }

/**
 * Added once the Athlete added it here, or once time off with its ID is on
 * the phone, such as from another phone; until then Not now stays on this
 * phone and can be undone while the time off has days to come.
 */
export const timeOffDraftView = ({
  draft,
  today,
  answer,
  timeOff,
}: {
  readonly draft: Interruption
  /** The phone's today, as YYYY-MM-DD. */
  readonly today: string
  readonly answer: TimeOffDraftAnswer | undefined
  readonly timeOff: readonly Pick<Interruption, 'id'>[]
}): TimeOffDraftView => {
  if (typeof answer === 'object')
    return { state: 'added', draftId: answer.added.draftId }
  if (timeOff.some(({ id }) => id === draft.id))
    return { state: 'added', draftId: undefined }
  if (draft.endsOn !== null && draft.endsOn < today) return { state: 'over' }
  return { state: answer === 'declined' ? 'declined' : 'drafted' }
}

/** Where the Draft of the plan that adding time off asked for stands. */
export type Redraft =
  | 'waiting'
  /** It is the Draft waiting for the Athlete's answer. */
  | 'arrived'
  /** It came and is no longer the Draft that waits: accepted, declined or replaced. */
  | 'done'
  | NoAnswer
  | 'failed'
  | 'refused'

/**
 * The Draft is asked for with `draftSeasonPlan` and the ID made on the phone,
 * which stays in the outbox until the Update that brings it; once it has
 * left with no Version of that ID, TrainWise answered it, so it is done.
 */
export const redraftOf = ({
  draftId,
  waitingDraftId,
  versionIds,
  outbox,
  failure,
}: {
  readonly draftId: string
  /** The Draft waiting for the Athlete's answer, if any. */
  readonly waitingDraftId: string | undefined
  readonly versionIds: readonly string[]
  readonly outbox: readonly {
    readonly name: string
    readonly payload: unknown
    readonly status: 'waiting' | 'accepted' | 'refused'
  }[]
  /** Why the last Update failed, or null. */
  readonly failure: string | null
}): Redraft => {
  if (waitingDraftId === draftId) return 'arrived'
  if (versionIds.includes(draftId)) return 'done'
  const sending = outbox.find(
    ({ name, payload }) =>
      name === 'draftSeasonPlan' &&
      (payload as { readonly id?: unknown }).id === draftId
  )
  if (sending === undefined) return 'done'
  if (sending.status === 'refused') return 'refused'
  // Rate limited is a short wait the next Update ends, as Last updated treats it.
  if (failure === null || failure === 'rate limited') return 'waiting'
  return gotNoAnswer(failure) ? failure : 'failed'
}

export const REDRAFT_WORDS: Readonly<
  Record<Exclude<Redraft, 'waiting' | 'arrived'>, string>
> = {
  done: 'TrainWise drafted your plan again with it. The Plan tab shows your plan.',
  offline:
    'No connection. Your time off is saved on this phone, and TrainWise drafts your plan again once you are back online.',
  unreachable: `${CANNOT_REACH} Your time off is saved on this phone, and TrainWise drafts your plan again once it can.`,
  failed:
    'TrainWise could not draft your plan again just now. Your time off is saved on this phone, and TrainWise tries again later.',
  refused:
    'TrainWise could not draft your plan again. Home says why, under A change was not saved.',
}
