import { isNotNull } from 'drizzle-orm'

import { comparisonOf, gapOf, isWaiting } from '@/activities/question'
import * as schema from '@/db/schema'
import { formatWeekday } from '@/format/format'
import { dayOf } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notice, type Notifier, tell } from './notice'

/**
 * Tells the Athlete of each question about an Activity that waits for them,
 * once, as `tell` describes. Tapping it opens that Activity, so an older
 * Notification opens its own question rather than Home's newest. One
 * answered on any phone, or past its last day, no longer waits, so its
 * Notification goes. The Athlete's Coach Settings say whether it notifies.
 */
export const tellOfQuestions = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  const today = dayOf(now)
  const waiting: Notice[] = db
    .select()
    .from(schema.activities)
    .where(isNotNull(schema.activities.question))
    .all()
    .flatMap((activity) =>
      isWaiting(activity.question, today)
        ? {
            id: activity.id,
            title: `${formatWeekday(activity.startedAt)}'s ${activity.name}`,
            body: `${gapOf(activity.question, comparisonOf(activity), activity.sport)} Why? Answer in one tap.`,
            url: `/activity/${activity.id}`,
          }
        : []
    )
  const settings = readCoachSettings(db)
  return tell(
    db,
    notifier,
    'question',
    waiting,
    waiting.map(({ id }) => id),
    {
      notify: notifies(settings).question,
      heldUntil: heldUntil(settings, now),
    }
  )
}
