import { AccessibilityInfo } from 'react-native'

import { startChange } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { saveChange } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { planApproved } from '@/ui/haptics'
import { updateNow } from '@/update/background'

/** Approves the Draft, which shows as the plan at once; the Update that follows brings when TrainWise approved it. */
export const approveDraft = (db: Database, id: string) =>
  startChange(db, () => {
    saveChange(db, { name: 'approveSeasonPlan', payload: { id } })
    tell('season_plan_accepted')
    planApproved()
    return updateNow(db)
  })

/** Declines the Draft, which leaves every screen at once while the plan stays as it is. */
export const declineDraft = (db: Database, id: string) => {
  saveChange(db, { name: 'declineSeasonPlan', payload: { id } })
  AccessibilityInfo.announceForAccessibility(
    'Declined. Your plan stays as it is.'
  )
  return updateNow(db)
}
