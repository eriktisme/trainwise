import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { AVAILABILITY, halfMarathon, inDays, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

describe('a Race Week', () => {
  it('reaches the phone in the week before an A Goal Event, its Taper naming the plan’s own Workouts', async () => {
    const goalEventId = uuidv7()
    await worker.asUser('user_in_race_week', async (user) => {
      const athlete = await signIn(user)
      const plan = uuidv7()
      await setAvailability(athlete, AVAILABILITY)
      await addGoalEvent(
        athlete,
        {
          ...halfMarathon(),
          id: goalEventId,
          date: inDays(7),
          minimumTarget: { kind: 'time', seconds: 6300 },
        },
        { id: uuidv7(), createdAt: new Date() }
      )
      await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
      await approveSeasonPlan(athlete, { id: plan })
    })

    const response = await fetch(
      `${environment.services.api?.url}/v1/updates`,
      {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken('user_in_race_week')}`,
        },
      }
    )
    const { raceWeeks = [], seasonPlans } = UpdatePage.parse(
      await response.json()
    )

    const planned = seasonPlans?.current?.phases
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts)
      .map(({ id }) => id)
    expect(raceWeeks).toMatchObject([
      { goalEventId, pacing: [{ finishSeconds: 6300 }] },
    ])
    expect(raceWeeks[0]?.taper).not.toEqual([])
    expect(planned).toEqual(expect.arrayContaining(raceWeeks[0]?.taper ?? []))
  })
})
