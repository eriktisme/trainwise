import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { leaseFreed, waitForRows } from '@/tests/jobs'
import { AVAILABILITY, daysFrom, today } from '@/tests/season-plans'
import { watching } from '@/tests/watch'
import { onEveryWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ;({ ownerUrl, workerUrl } = await migratedDatabase(environment))
})

// Runs from a week back, so there is training to plan on and none falls in the plan's first Week.
const ranBefore = async (user: string) => {
  const connection = await connect(workerUrl)
  try {
    await connection.asUser(user, async (scope) =>
      recordActivities(
        await signIn(scope),
        [7, 9, 11].map((back) => ({
          id: uuidv7(),
          sport: 'running' as const,
          name: 'Run',
          startedAt: new Date(`${daysFrom(today(), -back)}T07:00:00Z`),
          durationSeconds: 3600,
          distanceMeters: 11_000,
          averageHeartRate: 145,
          averagePower: null,
          trainingLoad: 60,
        }))
      )
    )
  } finally {
    await connection.close()
  }
}

// The newest message asking for the Athlete's Deliveries, such as an approval's, has been handled.
const delivered = async (athleteId: string) => {
  await waitForRows(
    ownerUrl,
    `select h.message_id from outbox.messages m
     left join outbox.handled_messages h on h.message_id = m.id
     where m.athlete_id = '${athleteId}' and m.type = 'deliver workouts'
     order by m.created_at desc, m.id desc limit 1`,
    ([newest]) => newest !== undefined && newest.message_id !== null
  )
  // So the next approval's run is never put off until the queue retries it.
  await leaseFreed(ownerUrl, athleteId)
}

describe("an approved Season Plan on the Athlete's watch, on every weekday", () => {
  it('reaches the calendar, and moves to the days of a newly approved plan: changed Workouts are updated there and removed ones deleted', async () => {
    const athletes = importing(environment, clerk)
    const watch = watching(environment, clerk, ownerUrl)
    await onEveryWeekday(async (days) => {
      const user = `user_on_the_watch_in_${days}_days`
      // Without agreeing to health data no Import runs, so the runs are recorded here instead.
      const { athleteId } = await athletes.connectAs(user, { agreed: false })
      await delivered(athleteId)
      await ranBefore(user)

      const first = await watch.approvePlan(user, AVAILABILITY)
      await delivered(athleteId)
      const planned = await watch.plannedFor(first)
      expect(planned).not.toEqual([])
      expect(await watch.workoutsOn(athleteId)).toEqual(planned)

      const second = await watch.approvePlan(user, {
        ...AVAILABILITY,
        preferredDays: [
          { day: 'monday', times: ['evening'] },
          { day: 'wednesday', times: ['evening'] },
          { day: 'saturday', times: ['morning'] },
        ],
      })
      await delivered(athleteId)
      const moved = await watch.plannedFor(second)
      expect(moved).not.toEqual(planned)
      expect(await watch.workoutsOn(athleteId)).toEqual(moved)
    })
  })
})
