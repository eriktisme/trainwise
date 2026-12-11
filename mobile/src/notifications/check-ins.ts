import { dayOf } from '@/plan/days'
import { checkInToday, isWaiting, readCheckIn } from '@/readiness/check-in'
import type { PhoneDatabase } from '@/update/update'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notice, type Notifier, tell } from './notice'

/**
 * Tells the Athlete once of today's Check-in while a question waits, as
 * `tell` describes, opening Home, where the Readiness card asks it. Once
 * answered on any phone, or once its day has passed, its Notification goes,
 * as it does once Check-ins are turned off; so the answer and the switch call
 * this too. It follows the Athlete's Coach Settings, and comes only where
 * Readiness shows.
 */
export const tellOfCheckIns = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date,
  readinessShows: boolean
): Promise<void> => {
  const checkIn = checkInToday(readCheckIn(db), dayOf(now))
  const settings = readCoachSettings(db)
  const held = heldUntil(settings, now)
  // Quiet hours that end on a later day would bring it once it can no longer be answered.
  const inTime = held === null || dayOf(held) === checkIn?.day
  const waiting: Notice[] =
    readinessShows && checkIn !== undefined && isWaiting(checkIn) && inTime
      ? [
          {
            id: checkIn.day,
            title: 'How do you feel today?',
            body: 'A one-tap Check-in. Your answer could change today’s Readiness.',
            url: '/',
          },
        ]
      : []
  const notify = notifies(settings).checkIn
  // Answered, or with Check-ins turned off, one already scheduled for after quiet hours goes too.
  return tell(
    db,
    notifier,
    'check-in',
    waiting,
    notify && checkIn !== undefined && isWaiting(checkIn) ? [checkIn.day] : [],
    { notify, heldUntil: held }
  )
}
