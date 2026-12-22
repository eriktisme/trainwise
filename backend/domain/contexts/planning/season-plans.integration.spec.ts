import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  approveSeasonPlan,
  draftSeasonPlan,
  seasonPlansOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { daysFrom } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

let connection: Connection
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  connection = await connect(database.workerUrl)
  ownerUrl = database.ownerUrl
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

  it('keep the days before a Draft approved mid-season as the Version current then planned them', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const [first, second] = [uuidv7(), uuidv7()]
    await connection.asUser('user_mid_season', async (user) => {
      const athlete = await signIn(user)
      await setAvailability(athlete, {
        hoursPerWeek: 6,
        preferredDays: [
          { day: 'tuesday', times: ['evening'] },
          { day: 'thursday', times: ['evening'] },
          { day: 'saturday', times: ['morning'] },
        ],
        doubleDays: [],
        gymAccess: false,
      })
      await draftSeasonPlan(athlete, { id: first, startsOn: today })
      await approveSeasonPlan(athlete, { id: first })
    })
    // A Draft can only start today, so the first plan is moved back three Weeks, as if approved then.
    const [stored] = await asOwner(
      ownerUrl,
      'select plan::text as plan from planning.season_plan_versions where id = $1',
      [first]
    )
    const moved = String(stored?.plan).replace(
      /"(\d{4}-\d{2}-\d{2})(\/|")/g,
      (_, day: string, end: string) => `"${daysFrom(day, -21)}${end}`
    )
    await asOwner(
      ownerUrl,
      'update planning.season_plan_versions set plan = $2::jsonb where id = $1',
      [first, moved]
    )

    const { current, past } = await connection.asUser(
      'user_mid_season',
      async (user) => {
        const athlete = await signIn(user)
        await draftSeasonPlan(athlete, { id: second, startsOn: today })
        await approveSeasonPlan(athlete, { id: second })
        return {
          current: (await seasonPlansOf(athlete)).current,
          past: await workoutsPlannedBetween(
            athlete,
            daysFrom(today, -21),
            daysFrom(today, -1)
          ),
        }
      }
    )

    expect(current?.plan.startsOn).toBe(daysFrom(today, -21))
    const planned = current?.plan.phases.flatMap(({ weeks }) =>
      weeks.flatMap(({ workouts }) => workouts.map(({ date }) => date))
    )
    expect(past.length).toBeGreaterThan(0)
    for (const { date, workouts } of past)
      expect(planned?.filter((day) => day === date)).toHaveLength(
        workouts.length
      )
  })
})
