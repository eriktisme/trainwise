import { and, asc, eq } from 'drizzle-orm'

import { workoutIdOf } from '@/domain/contexts/planning'
import type { AthleteScope } from '@/domain/db/connection'

import { deliveries } from '../adapters/tables'
import type { Provider } from '../domain/connection'
import type { DeliveryFailure, DeliveryStatus } from '../domain/delivery'

/** Where one Workout's Delivery stands, by the Workout's ID, as the app shows it. */
export interface WorkoutDelivery {
  readonly workoutId: string
  readonly date: string
  readonly status: DeliveryStatus
  readonly failure: DeliveryFailure | null
  readonly updatedAt: Date
}

/** Each of the Athlete's Workouts sent to a Provider, and where it stands, soonest first. */
export const workoutDeliveriesTo = async (
  { tx, athleteId }: AthleteScope,
  provider: Provider
): Promise<WorkoutDelivery[]> => {
  const rows = await tx
    .select({
      key: deliveries.key,
      date: deliveries.date,
      status: deliveries.status,
      failure: deliveries.failure,
      updatedAt: deliveries.updatedAt,
    })
    .from(deliveries)
    .where(
      and(
        eq(deliveries.athleteId, athleteId),
        eq(deliveries.provider, provider)
      )
    )
    .orderBy(asc(deliveries.date), asc(deliveries.key))
  // The key is the one planning names the Workout by, so its ID is the one the phone holds.
  return rows.map(({ key, ...delivery }) => ({
    workoutId: workoutIdOf(athleteId, key),
    ...delivery,
  }))
}
