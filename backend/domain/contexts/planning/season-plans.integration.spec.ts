import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import { approveSeasonPlan, draftSeasonPlan } from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

let connection: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(async () => {
  await connection.close()
})

describe('Season Plan Versions', () => {
  it('order by when they were drafted, even two drafted in one transaction', async () => {
    const startsOn = new Date().toISOString().slice(0, 10)
    // The later Draft gets the smaller ID, so only the time it was drafted can put it last.
    const [later, earlier] = [uuidv7(), uuidv7()].toSorted()
    if (later === undefined || earlier === undefined) throw new Error('No IDs.')

    const answers = await connection.asUser(
      'user_drafts_twice',
      async (user) => {
        const athlete = await signIn(user)
        await setAvailability(athlete, {
          hoursPerWeek: 4,
          preferredDays: [{ day: 'saturday', times: ['morning'] }],
          doubleDays: [],
          gymAccess: false,
        })
        await draftSeasonPlan(athlete, { id: earlier, startsOn })
        await draftSeasonPlan(athlete, { id: later, startsOn })
        return {
          earlier: await approveSeasonPlan(athlete, { id: earlier }),
          later: await approveSeasonPlan(athlete, { id: later }),
        }
      }
    )

    expect(answers.earlier).toMatchObject({ reason: 'newer draft' })
    expect(answers.later).toEqual({ status: 'accepted' })
  })
})
