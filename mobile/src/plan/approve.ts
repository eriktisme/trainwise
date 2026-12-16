import type { Database } from '@/db/database'
import { saveChange } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { planApproved } from '@/ui/haptics'
import { updateNow } from '@/update/background'

/** Approves the Draft, which shows as the plan at once; the Update that follows brings when TrainWise approved it. */
export const approveDraft = (db: Database, id: string) => {
  saveChange(db, { name: 'approveSeasonPlan', payload: { id } })
  tell('season_plan_accepted')
  planApproved()
  return updateNow(db)
}
