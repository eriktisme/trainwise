import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addInterruption,
  addSyntheticAthlete,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  closeWeeks,
  draftSeasonPlan,
  type KeptWeek,
  keptWeeksOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { halfMarathon } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_synthetic_kept_weeks'
const DAY_MS = 24 * 60 * 60 * 1000

let connection: Connection
// The Mondays of the first four whole Weeks the plan covers, and the load each planned.
let mondays: string[]
let planned: number[]
let judged: KeptWeek[]

const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
  connection.asUser(USER, async (user) => work(await signIn(user)))

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// One run on the Week's Tuesday carrying `load`, wherever the plan put its sessions.
const doneIn = (monday: string, load: number) => ({
  id: uuidv7(),
  sport: 'running' as const,
  name: 'Run',
  startedAt: new Date(`${addDays(monday, 1)}T10:00:00Z`),
  durationSeconds: 3600,
  distanceMeters: 10_000,
  averageHeartRate: 140,
  averagePower: null,
  trainingLoad: Math.round(load),
})

// Late enough that the fourth Week has ended everywhere, as the hourly or nightly run finds it.
const afterWeek = (monday: string) =>
  new Date(`${addDays(monday, 8)}T00:00:00Z`)

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
  const today = new Date().toISOString().slice(0, 10)
  const plan = uuidv7()
  await connection.asUser(USER, async (user) => {
    const added = await addSyntheticAthlete(user)
    if (added.outcome !== 'added') throw new Error('Not added.')
  })
  judged = await asAthlete(async (athlete) => {
    await setAvailability(athlete, {
      hoursPerWeek: 6,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'thursday', times: ['evening'] },
        { day: 'sunday', times: ['morning'] },
      ],
      doubleDays: [],
      gymAccess: false,
    })
    // Months ahead, so the plan covers every Week judged here.
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today })
    await approveSeasonPlan(athlete, { id: plan })
    const nextMonday = addDays(
      today,
      7 - ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)
    )
    mondays = [0, 7, 14, 21].map((days) => addDays(nextMonday, days))
    const days = await workoutsPlannedBetween(
      athlete,
      nextMonday,
      addDays(nextMonday, 27)
    )
    planned = mondays.map((monday) =>
      days
        .filter(({ date }) => monday <= date && date <= addDays(monday, 6))
        .flatMap(({ workouts }) => workouts)
        .reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0)
    )
    const [at85, at70, interrupted, over] = mondays as [
      string,
      string,
      string,
      string,
    ]
    await recordActivities(athlete, [
      doneIn(at85, 0.85 * (planned[0] ?? 0)),
      doneIn(at70, 0.7 * (planned[1] ?? 0)),
      doneIn(over, 1.6 * (planned[3] ?? 0)),
    ])
    await addInterruption(athlete, {
      id: uuidv7(),
      type: 'holiday',
      startsOn: interrupted,
      endsOn: addDays(interrupted, 6),
      restriction: null,
      easeBack: false,
    })
    return closeWeeks(athlete, afterWeek(over))
  })
})

afterAll(async () => {
  await connection.close()
})

describe('a Week judged when it closes', () => {
  it('is kept at 85% of its planned load, inside an Interruption and far over plan, and not at 70%', () => {
    expect(planned.every((load) => load > 0)).toBe(true)
    expect(
      judged
        .filter(({ weekOf }) => mondays.includes(weekOf))
        .map(({ weekOf, kept }) => [mondays.indexOf(weekOf), kept])
    ).toEqual([
      [0, true],
      [1, false],
      [2, true],
      [3, true],
    ])
  })

  it('stays as it was judged when an Activity of it arrives after it closed', async () => {
    const at70 = mondays[1] ?? ''
    const { before, after } = await asAthlete(async (athlete) => {
      const kept = (await keptWeeksOf(athlete)).find(
        ({ weekOf }) => weekOf === at70
      )
      await recordActivities(athlete, [doneIn(at70, planned[1] ?? 0)])
      await closeWeeks(athlete, afterWeek(addDays(at70, 28)))
      return {
        before: kept,
        after: (await keptWeeksOf(athlete)).find(
          ({ weekOf }) => weekOf === at70
        ),
      }
    })

    expect(before?.kept).toBe(false)
    expect(after).toEqual(before)
  })
})
