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
 * notifies after the Proposal is answered. One TrainWise sends as not
 * notifying, a small Win, counts as told too, and waits in the app for the
 * Weekly Review.
 */
export const tellOfInsights = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  // A Notification says only an Insight's words, so no link to a flagged section matters here.
  const views = insightViews(readInsightInputs(db), now, false)
  const rows = readInsights(db)
  const quiet = rows.filter((row) => !row.notifies).map(({ id }) => id)
  const riding = [...ridingOn(views).values()].map(({ id }) => id)
  toldWithout(db, 'insight', [...riding, ...quiet])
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
    rows.map(({ id }) => id),
    {
      notify: notifies(settings).insight,
      heldUntil: heldUntil(settings, now),
    }
  )
}
