import { v7 as uuidv7 } from 'uuid'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesActivities } from '../app/ports'
import { activities } from './tables'

export const postgresAthletesActivities = ({
  tx,
  athleteId,
}: AthleteScope): AthletesActivities => ({
  record: async (toRecord) => {
    if (toRecord.length === 0) return 0
    const added = await tx
      .insert(activities)
      .values(toRecord.map((activity) => ({ ...activity, athleteId })))
      .onConflictDoNothing({ target: activities.id })
      .returning({ id: activities.id })
    return added.length
  },
  recordFrom: async (provider, toRecord) => {
    if (toRecord.length === 0) return 0
    const added = await tx
      .insert(activities)
      .values(
        toRecord.map((activity) => ({
          ...activity,
          // Made once, here; an Activity already stored keeps the ID the phone has.
          id: uuidv7(),
          athleteId,
          provider,
        }))
      )
      .onConflictDoNothing({
        target: [
          activities.athleteId,
          activities.provider,
          activities.providerActivityId,
        ],
      })
      .returning({ id: activities.id })
    return added.length
  },
})
