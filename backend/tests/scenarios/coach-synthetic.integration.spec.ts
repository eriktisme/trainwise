import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { connect } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { askCoach, calling } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { linesOf, objectiveLine } from '@/tests/logs'
import { inDays } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

interface Seconds {
  readonly fastestSeconds: number
  readonly likelySeconds: number
  readonly slowestSeconds: number
}

const clerk = await localClerk()
const USERS = syntheticUsers(undefined)
let environment: TestEnvironment
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  const worker = await connect(database.workerUrl)
  const jobs = await connect(database.jobsUrl, { login: 'jobs' })
  try {
    await seedSyntheticAthletes({ worker, jobs }, USERS, {
      seed: 'coach',
      endsOn: new Date(),
    })
  } finally {
    await worker.close()
    await jobs.close()
  }
})

describe('the Coach, for each Synthetic Athlete', () => {
  it.each(Object.entries(USERS))(
    'reads every Workout of next Week as still planned, on its weekday, with the reasons the Training Engine recorded, for %s',
    async (_key, userId) => {
      const { answer } = await askCoach(
        environment,
        clerk,
        userId,
        calling({ name: 'week', input: { day: inDays(7) } })
      )

      const { workouts } = JSON.parse(answer) as {
        workouts: {
          reasons: unknown[]
          status: string
          date: { date: string; display: string }
        }[]
      }
      expect(workouts.length).toBeGreaterThan(0)
      for (const workout of workouts) {
        expect(workout.reasons.length).toBeGreaterThan(0)
        // Next Week is still to come, and each day reads with its weekday.
        expect(workout.status).toBe('planned')
        expect(workout.date.display).toMatch(
          /^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{1,2} [A-Z][a-z]+/
        )
      }
    }
  )

  it.each(Object.entries(USERS))(
    'reads the stored range, how sure it is and what holds it back most of each Goal Event ahead, for %s',
    async (_key, userId) => {
      const { answer } = await askCoach(
        environment,
        clerk,
        userId,
        calling({ name: 'forecast', input: {} })
      )
      const stored = await asOwner(
        ownerUrl,
        `select distinct on (f.goal_event_id) f.goal_event_id as id, f.forecast
         from planning.forecasts f join athletes.athletes a on a.id = f.athlete_id
         where a.user_id = $1 order by f.goal_event_id, f.day desc`,
        [userId]
      )

      // The seconds of a range, which the answer gives with the app's words for them.
      const range = (shown: Seconds | null | undefined) =>
        shown === null || shown === undefined
          ? shown
          : {
              fastestSeconds: shown.fastestSeconds,
              likelySeconds: shown.likelySeconds,
              slowestSeconds: shown.slowestSeconds,
            }
      const read = (
        JSON.parse(answer) as {
          goalEvent: { id: string }
          confidence: string
          today?: Seconds | null
          onTheDay?: Seconds | null
          whatToWorkOn: {
            judged: boolean
            limiter?: { code: string } | null
          } | null
        }[]
      ).map(({ goalEvent, confidence, today, onTheDay, whatToWorkOn }) => ({
        id: goalEvent.id,
        confidence,
        today: range(today),
        onTheDay: range(onTheDay),
        judged: whatToWorkOn?.judged,
        limiter: whatToWorkOn?.limiter?.code ?? null,
      }))
      expect(stored.length).toBeGreaterThan(0)
      expect(read.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
        stored.map(({ id, forecast }) => ({
          id,
          confidence: forecast.confidence,
          today: forecast.today,
          onTheDay: forecast.onTheDay,
          judged: forecast.judgement.kind === 'judged',
          limiter: forecast.judgement.limiter?.code ?? null,
        }))
      )
    }
  )

  it('counts each turn once, as a Synthetic Athlete’s, however often the phone asks for its answer', async () => {
    const ids = { id: uuidv7(), conversationId: uuidv7() }
    const turns = () =>
      linesOf('api', 'coach answered').filter((line) => line.synthetic === true)
    const before = turns().length

    await askCoach(environment, clerk, USERS.novice, 'Hello', ids)
    const again = await askCoach(environment, clerk, USERS.novice, 'Hello', {
      ...ids,
      coachOff: true,
    })
    // A later line from the same Worker, so any line the second ask wrote is in by now.
    const me = await fetch(`${environment.services.api?.url}/v1/me`, {
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken(USERS.novice)}`,
      },
    })
    await objectiveLine(
      'api',
      'request answered',
      (line) => line.route === '/v1/me' && line.synthetic === true
    )

    expect([me.status, again.events.at(-1)]).toEqual([
      200,
      { type: 'done', outcome: 'answered' },
    ])
    expect(turns().slice(before)).toEqual([
      expect.objectContaining({ outcome: 'answered' }),
    ])
  })

  it('adds up the Activities it reads, per Sport, by the athlete’s own days, as they are stored, so the Coach states totals it was given', async () => {
    const from = inDays(-13)
    const until = inDays(0)
    const { answer } = await askCoach(
      environment,
      clerk,
      USERS.novice,
      calling({ name: 'activities', input: { from, until } })
    )
    const stored = await asOwner(
      ownerUrl,
      `select a.sport, count(*)::int as activities,
         sum(a.training_load)::int as "trainingLoad",
         sum(a.duration_seconds)::int as "durationSeconds",
         sum(a.distance_meters)::int as "distanceMeters"
       from training.activities a join athletes.athletes t on t.id = a.athlete_id
         left join athletes.athlete_profiles p on p.athlete_id = t.id
       where t.user_id = $1
         and (a.started_at at time zone coalesce(p.time_zone, 'UTC'))::date between $2 and $3
       group by a.sport`,
      [USERS.novice, from, until]
    )

    const { totals } = JSON.parse(answer) as {
      totals: {
        bySport: {
          sport: string
          activities: number
          trainingLoad: { value: number }
          duration: { value: number }
          distance: { value: number } | null
        }[]
      }
    }
    const bySport = totals.bySport.map((each) => ({
      sport: each.sport,
      activities: each.activities,
      trainingLoad: each.trainingLoad.value,
      durationSeconds: each.duration.value,
      distanceMeters: each.distance?.value ?? null,
    }))
    expect(stored.length).toBeGreaterThan(0)
    expect(bySport).toEqual(expect.arrayContaining(stored))
    expect(bySport).toHaveLength(stored.length)
  })

  it('says which Workouts of a Week an Activity carried out and which TrainWise marked missed', async () => {
    const ask = async () => {
      const { answer } = await askCoach(
        environment,
        clerk,
        USERS.novice,
        calling({ name: 'week', input: { day: inDays(14) } })
      )
      return (
        JSON.parse(answer) as {
          workouts: {
            id: string
            sport: string
            status: string
            date: { date: string }
          }[]
        }
      ).workouts
    }
    const [carried, skipped] = await ask()
    if (carried === undefined || skipped === undefined)
      throw new Error('The Week holds too few Workouts.')
    const [athlete] = await asOwner(
      ownerUrl,
      'select id from athletes.athletes where user_id = $1',
      [USERS.novice]
    )
    await asOwner(
      ownerUrl,
      `insert into training.activity_matches (activity_id, athlete_id, status, workout_id, workout_date)
       values (gen_random_uuid(), $1, 'matched', $2, $3)`,
      [athlete?.id, carried.id, carried.date.date]
    )
    await asOwner(
      ownerUrl,
      `insert into training.missed_workouts (workout_id, athlete_id, date, sport)
       values ($1, $2, $3, $4)`,
      [skipped.id, athlete?.id, skipped.date.date, skipped.sport]
    )

    const [first, second, ...rest] = await ask()

    expect([first?.status, second?.status]).toEqual(['done', 'missed'])
    for (const each of rest) expect(each.status).toBe('planned')
  })
})
