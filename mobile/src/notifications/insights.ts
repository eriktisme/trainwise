import { readInsightInputs, readInsights } from '@/insights/rows'
import { insightViews, ridingOn } from '@/insights/view'
import type { PhoneDatabase } from '@/update/update'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notifier, tell, toldWithout } from './notice'

/**
 * Tells the Athlete once of each Insight that arrived with an Update, as
 * `tell` describes and their Coach Settings allow, opening its sheet. One
 * that suggests a Proposal still waiting is told by that Proposal's own
 * Notification, in the Insight's words, so it counts as told and never
 * notifies after the Proposal is answered. Insights show only where the
 * Coach does, so elsewhere each counts as told without a Notification.
 */
export const tellOfInsights = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date,
  coachShows: boolean
): Promise<void> => {
  const views = insightViews(readInsightInputs(db), now)
  const riding = [...ridingOn(views).values()]
  toldWithout(
    db,
    'insight',
    riding.map(({ id }) => id)
  )
  const settings = readCoachSettings(db)
  return tell(
    db,
    notifier,
    'insight',
    views.map(({ id, title, body }) => ({
      id,
      title,
      body,
      url: `/insight/${id}`,
    })),
    readInsights(db).map(({ id }) => id),
    {
      notify: coachShows && notifies(settings).insight,
      heldUntil: heldUntil(settings, now),
    }
  )
}
