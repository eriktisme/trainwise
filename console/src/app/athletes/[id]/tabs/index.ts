import { auditTab } from './audit/audit-tab'
import { deliveryTab } from './delivery/delivery-tab'
import { healthTab } from './health/health-tab'
import { planTab } from './plan/plan-tab'
import { subscriptionTab } from './subscription/subscription-tab'
import type { AthleteTab } from './tab'

/** The tabs of an Athlete's page, in the order they stand; a tab is listed once it is built. */
export const TABS: readonly AthleteTab[] = [
  planTab,
  deliveryTab,
  subscriptionTab,
  healthTab,
  auditTab,
]
