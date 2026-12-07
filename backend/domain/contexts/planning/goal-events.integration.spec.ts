import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  changeGoalEvent,
  type GoalEvent,
  goalEventsOf,
  removeGoalEvent,
} from '@/domain/contexts/planning'
import {
  type AthleteScope,
  connect,
  type Connection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

const INSUFFICIENT_PRIVILEGE = '42501'

let connection: Connection

// What the sync context tells a handler about the Command it runs.
const made = () => ({ id: uuidv7(), createdAt: new Date() })

const marathon = (): GoalEvent => ({
  id: uuidv7(),
  name: 'Autumn marathon',
  date: '2099-10-10',
  sport: 'running',
  distanceMeters: 42_195,
  priority: 'A',
  minimumTarget: { kind: 'time', seconds: 14_400 },
  stretchTarget: { kind: 'time', seconds: 13_500 },
})

const as =
  (userId: string) =>
  <T>(work: (athlete: AthleteScope) => Promise<T>): Promise<T> =>
    connection.asUser(userId, async (user) => work(await signIn(user)))
const asFirst = as('user_first')
const asSecond = as('user_second')

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(async () => {
  await connection.close()
})

describe('Goal Events', () => {
  it('change nothing when each command arrives again, even an add after its remove', async () => {
    const event = marathon()
    const changed = { ...event, name: 'Autumn marathon, again' }
    const send = async (athlete: AthleteScope) => {
      await addGoalEvent(athlete, event, made())
      await changeGoalEvent(athlete, changed, made())
    }
    await asFirst(send)

    const repeated = await asFirst(async (athlete) => {
      await send(athlete)
      return goalEventsOf(athlete)
    })
    const lateAdd = await asFirst(async (athlete) => {
      await removeGoalEvent(athlete, { id: event.id })
      return {
        remove: await removeGoalEvent(athlete, { id: event.id }),
        add: await addGoalEvent(athlete, event, made()),
        events: await goalEventsOf(athlete),
      }
    })

    expect(repeated.filter(({ id }) => id === event.id)).toEqual([changed])
    expect(lateAdd).toEqual({
      remove: { status: 'accepted' },
      add: { status: 'accepted' },
      events: expect.not.arrayContaining([
        expect.objectContaining({ id: event.id }),
      ]),
    })
  })

  it("are the athlete's own: a second athlete can neither see nor change them", async () => {
    const event = marathon()
    const first = await asFirst(async (athlete) => {
      await addGoalEvent(athlete, event, made())
      return athlete.athleteId
    })

    const second = await asSecond(async (athlete) => ({
      events: await goalEventsOf(athlete),
      forgetsToFilter: (
        await athlete.tx.execute(sql`select id from planning.goal_events`)
      ).rows,
      change: await changeGoalEvent(
        athlete,
        { ...event, name: 'Taken' },
        made()
      ),
      remove: await removeGoalEvent(athlete, { id: event.id }),
      updatesAround: (
        await athlete.tx.execute(
          sql`update planning.goal_events set name = 'Taken' where id = ${event.id} returning id`
        )
      ).rows,
    }))
    const addForFirst = await asSecond((athlete) =>
      athlete.tx
        .execute(
          sql`insert into planning.goal_events (id, athlete_id, name, date, sport, distance_meters, priority)
            values (${uuidv7()}, ${first}, 'Planted', '2099-01-01', 'running', 5000, 'C')`
        )
        .then(
          () => 'not refused',
          (error: Error) => Reflect.get(error.cause as object, 'code')
        )
    )
    const firstsAfter = await asFirst(goalEventsOf)

    expect(second).toEqual({
      events: [],
      forgetsToFilter: [],
      change: expect.objectContaining({ reason: 'goal event not found' }),
      remove: expect.objectContaining({ reason: 'goal event not found' }),
      updatesAround: [],
    })
    expect(addForFirst).toBe(INSUFFICIENT_PRIVILEGE)
    expect(firstsAfter).toContainEqual(event)
  })
})
