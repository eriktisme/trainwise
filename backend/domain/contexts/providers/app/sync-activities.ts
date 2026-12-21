import type { ProviderActivity } from '@/domain/contexts/training'
import { errorIdentity } from '@repo/contracts'

import {
  activityFromIntervals,
  type IntervalsActivity,
  PAGE_SIZE,
} from '../domain/import'
import {
  type AskIntervalsPorts,
  type Asking,
  askIntervals,
} from './ask-intervals'
import { missedByWebhooks } from '../domain/webhook'
import type { IntervalsActivitiesApi } from './import'
import { utcDayOf } from '@/domain/platform/time-zone'

export interface SyncActivitiesPorts extends AskIntervalsPorts {
  readonly intervals: IntervalsActivitiesApi
  /** The last place the Athlete's Update has handed out, read before asking Intervals.icu. */
  readonly position: () => Promise<number>
  /**
   * Stores and removes, as the Athlete, in one transaction of its own, only
   * while the Connection made at `connectedAt` still stands, so a reconnect
   * to another account in between changes nothing. It stores nothing removed
   * after `notRemovedAfter`, which a webhook handled meanwhile has deleted.
   */
  readonly write: (
    connectedAt: Date,
    change: {
      readonly store: readonly ProviderActivity[]
      readonly remove: readonly string[]
      readonly notRemovedAfter: number
    }
  ) => Promise<void>
}

// One rule for webhooks and the nightly pass: one TrainWise cannot keep, such as a swim, is removed.
const sorted = (
  listed: readonly IntervalsActivity[]
): { store: ProviderActivity[]; remove: string[] } => {
  const store: ProviderActivity[] = []
  const remove: string[] = []
  for (const each of listed) {
    const activity = activityFromIntervals(each)
    if (activity === undefined) remove.push(each.id)
    else store.push(activity)
  }
  return { store, remove }
}

/** What became of a Sync; only `synced` changed anything, and only `unavailable` is worth trying again. */
export type SyncingActivities =
  | { readonly outcome: 'synced' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

/*
 * Brings one Activity at Intervals.icu up to date in TrainWise: stored or
 * replaced as Intervals.icu holds it, or removed once Intervals.icu no longer
 * has it or it is one TrainWise cannot keep, such as a type changed to a
 * swim. The webhook only says which Activity to look at; what is stored is
 * always what the Athlete's own token reads.
 */
export const syncActivity = async (
  ports: SyncActivitiesPorts,
  activityId: string
): Promise<SyncingActivities> => {
  const notRemovedAfter = await ports.position()
  const asked = await askIntervals(ports, (accessToken) =>
    ports.intervals.activity({ accessToken, activityId })
  )
  if (asked.outcome !== 'answered') return asked
  await ports.write(asked.connection.connectedAt, {
    ...(asked.value === null
      ? { store: [], remove: [activityId] }
      : sorted([asked.value])),
    notRemovedAfter,
  })
  return { outcome: 'synced' }
}

export interface CatchUpPorts extends SyncActivitiesPorts {
  /** When TrainWise last received a webhook about any Athlete's Activity, or null when none is kept. */
  readonly lastActivityWebhookAt: () => Promise<Date | null>
}

/**
 * How many Activities came without the webhook Intervals.icu should have
 * sent, or why that went unchecked, which never fails the pass itself.
 */
export type WebhookCheck =
  | { readonly missed: number }
  | { readonly unchecked: string }

/** What became of the nightly pass. */
export type CatchingUp =
  | { readonly outcome: 'synced'; readonly webhooks: WebhookCheck }
  | Exclude<SyncingActivities, { readonly outcome: 'synced' }>

/** How far back the nightly pass looks, in days: past any webhook Intervals.icu gave up retrying. */
export const CATCH_UP_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

/*
 * How far back the check for missed webhooks looks, at most: well inside the
 * 14 days the outbox keeps a webhook's message, so a last webhook forgotten
 * after a quiet spell never makes an old Activity look missed. Each night
 * only needs to judge what arrived since the night before.
 */
const WEBHOOK_CHECK_DAYS = 2

const webhookCheck = async (
  ports: CatchUpPorts,
  listed: readonly IntervalsActivity[],
  connectedAt: Date
): Promise<WebhookCheck> => {
  let lastWebhook: Date | null
  try {
    lastWebhook = await ports.lastActivityWebhookAt()
  } catch (error) {
    return { unchecked: errorIdentity(error) }
  }
  const now = ports.now()
  // Intervals.icu sends no webhook for what it had before the Connection.
  const since = Math.max(
    lastWebhook?.getTime() ?? 0,
    connectedAt.getTime(),
    now - WEBHOOK_CHECK_DAYS * DAY_MS
  )
  return { missed: missedByWebhooks(listed, new Date(since), now) }
}

/*
 * The nightly pass: stores every Activity of the last CATCH_UP_DAYS that a
 * webhook missed or that changed since, in one request. An unchanged
 * Activity keeps its place, so the phone is sent only what changed.
 */
export const catchUpActivities = async (
  ports: CatchUpPorts
): Promise<CatchingUp> => {
  // A day early, since Intervals.icu reads it as the Athlete's local date.
  const oldest = utcDayOf(ports.now() - (CATCH_UP_DAYS + 1) * DAY_MS)
  const notRemovedAfter = await ports.position()
  const asked = await askIntervals(
    ports,
    async (accessToken, providerAthleteId) => {
      const listed = await ports.intervals.listActivities({
        accessToken,
        providerAthleteId,
        oldest,
        newest: null,
        limit: PAGE_SIZE,
      })
      return listed.outcome === 'page'
        ? { outcome: 'answered', value: listed.activities }
        : listed
    },
    // The list is of the Athlete's own account, so a refusal of it is the account's.
    { accountLevel: true }
  )
  if (asked.outcome !== 'answered') return asked
  await ports.write(asked.connection.connectedAt, {
    ...sorted(asked.value),
    notRemovedAfter,
  })
  return {
    outcome: 'synced',
    webhooks: await webhookCheck(
      ports,
      asked.value,
      asked.connection.connectedAt
    ),
  }
}
