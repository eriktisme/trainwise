import type {
  AuditWhy,
  Bounded,
  ConsoleActivity,
  ConsoleDelivery,
  DeliveryTab,
} from '@repo/contracts'

import {
  intervalsImportStatusOf,
  type Provider,
  PROVIDERS,
} from '@/domain/contexts/providers'
import {
  newestActivityStoredOf,
  type RecentActivity,
  recentActivitiesOf,
} from '@/domain/contexts/training'
import type { ConsoleConnection, ConsoleScope } from '@/domain/db/connection'
import { isoInstant } from '@/domain/platform/time-zone'

import { shownConnectionsOf, shownDeliveriesOf } from './checks'
import { lookAt } from './look'

/** The most rows of each list. */
export const MOST_ROWS = 30

const bounded = <Row>(rows: readonly Row[]): Bounded<Row> => ({
  rows: rows.slice(0, MOST_ROWS),
  more: rows.length > MOST_ROWS,
})

const activityOf = ({
  status,
  workoutDate,
  ...activity
}: RecentActivity): ConsoleActivity => {
  if (status === null) return { ...activity, match: null }
  if (status !== 'matched' && status !== 'replaced')
    return { ...activity, match: { status } }
  // The table's own check gives either one its Workout, and matching writes the day with it.
  if (workoutDate === null) throw new Error('A Match without its day.')
  return { ...activity, match: { status, workoutDate } }
}

// What went wrong comes first, so a longer list never cuts off what fails the check.
const deliveriesTo = async (
  scope: ConsoleScope,
  provider: Provider,
  now: Date
): Promise<Bounded<ConsoleDelivery>> =>
  bounded(
    (await shownDeliveriesOf(scope, provider, now)).toSorted(
      (a, b) => Number(b.wrong) - Number(a.wrong)
    )
  )

/** Opens the Activities and Delivery tab of an Athlete's page. */
export const openDeliveryTab = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string
): Promise<DeliveryTab | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_delivery_tab', athleteId },
    async (scope) => {
      const now = new Date()
      const connections = await shownConnectionsOf(scope)
      const stored = await newestActivityStoredOf(scope)
      return {
        providers: PROVIDERS.map((provider) => {
          const found = connections.find((each) => each.provider === provider)
          const newest = stored.get(provider)
          return {
            provider,
            connection:
              found === undefined
                ? null
                : { connectedAt: found.connectedAt, lostAt: found.lostAt },
            newActivityAt: newest === undefined ? null : isoInstant(newest),
          }
        }),
        imported: (await intervalsImportStatusOf(scope)) ?? null,
        activities: bounded(
          (await recentActivitiesOf(scope, MOST_ROWS + 1)).map(activityOf)
        ),
        toIntervals: await deliveriesTo(scope, 'intervals.icu', now),
        toHevy: await deliveriesTo(scope, 'hevy', now),
      }
    }
  )
