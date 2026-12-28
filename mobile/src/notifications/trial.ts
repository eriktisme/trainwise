import type { PhoneDatabase } from '@/update/update'
import { formatDayOfYear } from '@/format/format'
import { dayOf } from '@/plan/days'
import { readEntitlement } from '@/subscription/entitlement'
import { cancelBy, daysBefore, REMIND_DAYS_BEFORE } from '@/subscription/trial'

import { atClock, isQuiet, readCoachSettings } from './coach-settings'
import type { Notifier } from './notice'
import type { Reminder } from './reminder'

/**
 * The reminder that the free trial is about to end, with the date and the
 * price, `price` being such as "€129.99 a year". It leaves a full day before
 * the last day to cancel without paying, so quiet hours bring it forward,
 * never to the next day. None without a trial that will turn into a paid
 * subscription, so cancelling takes it away.
 */
export const trialReminderOf = (
  db: PhoneDatabase,
  price: string | undefined,
  now: Date
): Reminder | undefined => {
  const held = readEntitlement(db)
  if (!held?.active || held.kind !== 'trial' || !held.renews) return undefined
  const { endsAt } = held
  if (endsAt === null) return undefined
  const settings = readCoachSettings(db)
  const due = daysBefore(endsAt, REMIND_DAYS_BEFORE)
  // Quiet hours that cross midnight began the evening before when the time is before they end.
  const from = atClock(due, settings.quietFrom)
  const before = new Date(from.getTime() - 60_000)
  const at = !isQuiet(settings, due)
    ? due
    : // From midnight, just before them is already the day before.
      from <= due && dayOf(before) === dayOf(due)
      ? before
      : atClock(due, settings.quietUntil)
  if (at <= now || dayOf(at) !== dayOf(due)) return undefined
  return {
    at,
    title: `Your free trial ends on ${formatDayOfYear(endsAt, due)}`,
    body: `${price === undefined ? 'Your subscription starts then' : `Then it is ${price}`}, unless you cancel by ${formatDayOfYear(cancelBy(endsAt), due)}.`,
  }
}

/** Schedules the trial's reminder again from what the phone holds now, after each Update; without permission to notify there is none. */
export const scheduleTrialReminder = async (
  db: PhoneDatabase,
  notifier: Notifier,
  priceOf: () => Promise<string | undefined>,
  now: Date
): Promise<void> => {
  const due = trialReminderOf(db, undefined, now)
  const reminds =
    due !== undefined && (await notifier.permission()) === 'granted'
  await notifier.remindOfTrial(
    reminds ? trialReminderOf(db, await priceOf(), now) : undefined
  )
}
