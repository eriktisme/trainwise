import { dayOf } from '@/plan/days'
import { checkInToday, isWaiting, readCheckIn } from '@/readiness/check-in'
import type { PhoneDatabase } from '@/update/update'

import { heldUntil, readCoachSettings } from './coach-settings'
import { type Notice, type Notifier, tell } from './notice'

/**
 * Tells the Athlete once of today's Check-in while a question waits, as
 * `tell` describes, opening Home, where the Readiness card asks it. Once
 * answered on any phone, or once its day has passed, its Notification goes.
 * It follows the Athlete's quiet hours, and comes only where Readiness shows.
 */
export const tellOfCheckIns = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date,
  readinessShows: boolean
): Promise<void> => {
  const checkIn = checkInToday(readCheckIn(db), dayOf(now))
  const waiting: Notice[] =
    readinessShows && checkIn !== undefined && isWaiting(checkIn)
      ? [
          {
            id: checkIn.day,
            title: 'How do you feel today?',
            body: 'A one-tap Check-in. Your answer could change today’s Readiness.',
            url: '/',
          },
        ]
      : []
  return tell(
    db,
    notifier,
    'check-in',
    waiting,
    waiting.map(({ id }) => id),
    { notify: true, heldUntil: heldUntil(readCoachSettings(db), now) }
  )
}
