import type { AccessEnded } from '@repo/contracts'

import { gotNoAnswer, type NoAnswer } from '@/api/status'
import { readConsents } from '@/consents/rows'
import { formatLongDay } from '@/format/format'
import { readUpdate } from '@/update/state'
import type { PhoneDatabase } from '@/update/update'

import { readNewestTurn } from './rows'
import { pausedUntil, resumesOnOf, type TurnRow } from './turn'

export type CoachStatus =
  | { readonly kind: 'ready' }
  /** The Athlete's access ended, so what the Coach said is still there to read. */
  | { readonly kind: 'ended'; readonly what: AccessEnded }
  /** The Athlete has not turned the Coach on, so nothing goes to Anthropic. */
  | { readonly kind: 'off' }
  | { readonly kind: 'offline'; readonly why: NoAnswer }
  /** This month's limit is reached; `until` is the day it answers again, YYYY-MM-DD. */
  | { readonly kind: 'paused'; readonly until: string }

export const readStatusInputs = (db: PhoneDatabase) => ({
  update: readUpdate(db),
  newest: readNewestTurn(db),
  on: readConsents(db).coach === true,
})

/** Whether the Coach can answer on `today`, YYYY-MM-DD: not once their access ended, before the Athlete turns it on, while TrainWise cannot be reached, nor once this month's limit is reached. */
export const statusOf = (
  { update, newest, on }: ReturnType<typeof readStatusInputs>,
  today: string,
  ended: AccessEnded | undefined
): CoachStatus => {
  const until = pausedUntil(newest, today, update?.coachLimitRaisedAt ?? null)
  if (ended !== undefined) return { kind: 'ended', what: ended }
  if (!on) return { kind: 'off' }
  if (until !== undefined) return { kind: 'paused', until }
  const failure = update?.failure
  return gotNoAnswer(failure)
    ? { kind: 'offline', why: failure }
    : { kind: 'ready' }
}

/** The day the Coach answers again, such as "Friday 1 January". */
export const resumeDay = (until: string): string =>
  formatLongDay(new Date(`${until}T00:00:00`))

/** What a turn the month's limit stopped says, by whether the Coach can answer now, so an old one never disagrees with the composer. */
export const overCapWords = (
  turn: Pick<TurnRow, 'askedAt' | 'resumesOn' | 'insightId' | 'activityId'>,
  status: CoachStatus
): { readonly title: string; readonly next?: string } => {
  const again =
    status.kind === 'paused'
      ? `It answers again on ${resumeDay(status.until)}.`
      : undefined
  // One the Coach took on its own stops before the limit, and the Athlete has nothing to ask again.
  if (turn.insightId !== null || turn.activityId !== null)
    return {
      title:
        'The Coach stopped here, to keep what was left of the month’s limit for your own questions',
      next: again,
    }
  if (status.kind === 'paused' && status.until === resumesOnOf(turn))
    return {
      title: 'The Coach has reached this month’s limit',
      next: `${again} Your plan, changes waiting and Something hurts work as usual.`,
    }
  return {
    title: 'The Coach had reached its limit for the month',
    next:
      status.kind === 'ready'
        ? 'That has passed, so you can ask this again.'
        : again,
  }
}
