import { notInArray } from 'drizzle-orm'

import * as schema from '@/db/schema'
import { type ProposalRow, readWaitingProposals } from '@/plan/proposals'
import { thresholdProposalView } from '@/thresholds/proposal-view'
import {
  readThresholdProposals,
  type ThresholdProposalRow,
} from '@/thresholds/proposals'
import type { PhoneDatabase } from '@/update/update'

/** One Notification, and the screen tapping it opens. */
export interface ProposalNotice {
  readonly proposalId: string
  readonly title: string
  readonly body: string
  readonly url: string
}

/** Where the app is when an Update ends: in front, closed or in the background, or neither, such as while it opens. */
export type AppPlace = 'front' | 'background' | 'between'

/** `undetermined` only while the phone may still ask; one it may no longer ask counts as denied. */
export type Permission = 'granted' | 'undetermined' | 'denied'

/** What the phone itself does with Notifications. */
export interface Notifier {
  readonly place: () => AppPlace
  readonly permission: () => Promise<Permission>
  readonly ask: () => Promise<unknown>
  readonly post: (notice: ProposalNotice) => Promise<unknown>
}

const ANSWER = 'Open it to approve or decline.'

const OPTION_CODES = new Set(['moved', 'swapped', 'shortened', 'eased'])
const PAIN_CODES = new Set([
  'pain-eased',
  'pain-lengthened',
  'see-a-professional',
])

// By what it answers, in the order the Athlete would most want to know it.
const planNotice = (row: ProposalRow): ProposalNotice => {
  const codes = row.reasons.map(({ code }) => code)
  const why = codes.some((code) => PAIN_CODES.has(code))
    ? 'For the pain you reported. '
    : codes.includes('missed-workout')
      ? 'For a missed workout. '
      : codes.some((code) => OPTION_CODES.has(code))
        ? 'For the change you chose. '
        : ''
  return {
    proposalId: row.id,
    title: 'A change to your plan',
    body: `${why}${ANSWER}`,
    url: `/proposal/${row.id}`,
  }
}

const thresholdNotice = (
  row: ThresholdProposalRow,
  now: Date
): ProposalNotice | undefined => {
  const view = thresholdProposalView(row, [], now)
  // A measure this build cannot show has no card either.
  if (view === undefined) return undefined
  return {
    proposalId: row.id,
    title: view.title,
    body: `${view.forWhom}, from ${view.was} to ${view.now}. ${ANSWER}`,
    url: `/threshold-proposal/${row.id}`,
  }
}

const waitingNotices = (db: PhoneDatabase, now: Date): ProposalNotice[] => [
  ...readWaitingProposals(db).map(planNotice),
  ...readThresholdProposals(db)
    .filter(({ answer }) => answer === null)
    .flatMap((row) => thresholdNotice(row, now) ?? []),
]

// Records the waiting Proposals not told of yet as told, forgetting any TrainWise no longer sends.
const takeFresh = (
  db: PhoneDatabase,
  waiting: readonly ProposalNotice[]
): ProposalNotice[] =>
  db.transaction((tx) => {
    const kept = [
      ...tx.select({ id: schema.proposals.id }).from(schema.proposals).all(),
      ...tx
        .select({ id: schema.thresholdProposals.id })
        .from(schema.thresholdProposals)
        .all(),
    ].map(({ id }) => id)
    tx.delete(schema.toldProposals)
      .where(notInArray(schema.toldProposals.proposalId, kept))
      .run()
    const told = new Set(
      tx
        .select()
        .from(schema.toldProposals)
        .all()
        .map(({ proposalId }) => proposalId)
    )
    const fresh = waiting.filter(({ proposalId }) => !told.has(proposalId))
    for (const { proposalId } of fresh)
      tx.insert(schema.toldProposals).values({ proposalId }).run()
    return fresh
  })

/**
 * Tells the Athlete of each Proposal that arrived with an Update, once. With
 * the app closed, a Notification opens it; with the app in front, its card
 * already shows, and the first time one waits the phone asks whether
 * TrainWise may notify. Without that permission nothing is posted, and the
 * Proposal still waits on Home.
 */
export const tellOfProposals = async (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  // Coach settings (#124) will choose here which kinds of Proposal notify; until then, every kind does.
  const waiting = waitingNotices(db, now)
  const fresh = takeFresh(db, waiting)
  const place = notifier.place()
  if (place === 'front') {
    if (waiting.length > 0 && (await notifier.permission()) === 'undetermined')
      await notifier.ask()
    return
  }
  if (place !== 'background' || fresh.length === 0) return
  if ((await notifier.permission()) !== 'granted') return
  for (const notice of fresh) await notifier.post(notice)
}
