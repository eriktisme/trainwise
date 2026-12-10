import { v5 as uuidv5 } from 'uuid'
import { z } from 'zod'

import { type IntervalsActivity, isStravaStub } from './import'

const Id = z.union([z.string().min(1), z.number()]).transform(String)

// Loose on purpose: a field Intervals.icu adds, or one it leaves out, must not refuse the webhook.
const ReceivedEvent = z.object({
  athlete_id: Id,
  type: z.string(),
  timestamp: z.string().optional(),
  activity: z.object({ id: Id }).optional(),
  activity_id: Id.optional(),
})

/** What Intervals.icu POSTs to the webhook, as its forum's API cookbook shows it; a long one is taken in groups, never refused. */
export const IntervalsWebhookBody = z.object({
  events: z.array(z.unknown()),
})

/** The secret Intervals.icu sends in each webhook's body, read apart so a wrong shape is refused as unauthorised. */
export const IntervalsWebhookSecret = z.object({ secret: z.string() })

/** One event of a webhook, kept to IDs and plain values, since it travels on to the jobs Worker. */
export interface WebhookEvent {
  /** The Intervals.icu Athlete it is about, which may be connected to several TrainWise Athletes. */
  readonly providerAthleteId: string
  readonly type: string
  readonly activityId: string | null
  readonly timestamp: string | null
  /** Made from every field the event came with, to tell one without a time from another. */
  readonly fingerprint: string
}

// Fixed, so the same event always gives the same fingerprint.
const FINGERPRINT_NAMESPACE = '2b0c7d4e-9a1f-5e3b-8c6d-4f7a9e2b1c0d'

// Keys sorted at every level, so the same event written in another order matches.
const canonical = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value !== null && typeof value === 'object'
      ? `{${Object.keys(value)
          .toSorted((a, b) => a.localeCompare(b))
          .map(
            (key) =>
              `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`
          )
          .join(',')}}`
      : JSON.stringify(value)

/** Every event of a webhook body that names an Athlete; one that does not is skipped, not refused. */
export const webhookEventsOf = (
  body: z.infer<typeof IntervalsWebhookBody>
): WebhookEvent[] =>
  body.events.flatMap((each) => {
    const event = ReceivedEvent.safeParse(each)
    if (!event.success) return []
    return [
      {
        providerAthleteId: event.data.athlete_id,
        type: event.data.type,
        activityId: event.data.activity?.id ?? event.data.activity_id ?? null,
        timestamp: event.data.timestamp ?? null,
        fingerprint: uuidv5(canonical(each), FINGERPRINT_NAMESPACE),
      },
    ]
  })

const ACTIVITY_EVENTS = new Set([
  'ACTIVITY_UPLOADED',
  'ACTIVITY_UPDATED',
  'ACTIVITY_ANALYZED',
  'ACTIVITY_DELETED',
])

/** What an event asks TrainWise to do for each Athlete holding the account it names. */
export type WebhookWork =
  | { readonly type: 'sync activity'; readonly activityId: string }
  | { readonly type: 'sync thresholds' }
  | { readonly type: 'check intervals access' }
  | { readonly type: 'sync wellness' }

/** The work an event asks for, or undefined for one TrainWise does not follow. */
export const workOf = (event: WebhookEvent): WebhookWork | undefined => {
  // Each looks the Activity up again, so an upload, a change and a deletion are all the same work.
  if (ACTIVITY_EVENTS.has(event.type))
    return event.activityId === null
      ? undefined
      : { type: 'sync activity', activityId: event.activityId }
  if (event.type === 'SPORT_SETTINGS_UPDATED')
    return { type: 'sync thresholds' }
  if (event.type === 'APP_SCOPE_CHANGED')
    return { type: 'check intervals access' }
  // The Manage App page offers a wellness type ("... HRV etc. updated"), but no Intervals.icu document names it, so this name is assumed
  // until the jobs Worker's "webhook received" log shows the real one. It reads the recent days again, so what it carries does not matter.
  if (event.type === 'WELLNESS_UPDATED') return { type: 'sync wellness' }
  return undefined
}

/**
 * The name a message's ID is made from, so Intervals.icu sending the same
 * event again records nothing new, while a later event about the same
 * Activity, with its own time, does. Without a time, every field of the
 * event tells them apart.
 */
export const webhookMessageName = (
  athleteId: string,
  event: WebhookEvent
): string =>
  event.timestamp === null
    ? `intervals-webhook:${athleteId}:${event.fingerprint}`
    : `intervals-webhook:${athleteId}:${event.type}:${event.activityId ?? ''}:${event.timestamp}`

/** How long Intervals.icu gets to deliver an Activity's webhook, retries included, before one that never came counts as missed. */
export const WEBHOOK_GRACE_MS = 3 * 60 * 60 * 1000

/*
 * How many listed Activities Intervals.icu got after `since`, the later of
 * the last Activity webhook and the Connection, and more than
 * WEBHOOK_GRACE_MS before `now`, which each should have sent a webhook for.
 * An Athlete who did not train has none, and Strava sends no webhook at all.
 */
export const missedByWebhooks = (
  listed: readonly IntervalsActivity[],
  since: Date,
  now: number
): number =>
  listed.filter((activity) => {
    if (isStravaStub(activity) || activity.created === undefined) return false
    const created = new Date(activity.created).getTime()
    return created > since.getTime() && created < now - WEBHOOK_GRACE_MS
  }).length
