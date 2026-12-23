import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  HevyAuthorization,
  HevyConnection,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { workoutIdOf } from '@/domain/contexts/planning'
import { localClerk } from '@/tests/clerk'
import { askCoach, calling } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import {
  FAKE_CUSTOM_EXERCISE,
  FAKE_HEVY_USER,
} from '@/tests/fake-intervals/hevy'
import { importing } from '@/tests/importing'
import { approveAt } from '@/tests/intervals'
import { waitForRows } from '@/tests/jobs'
import { command, inDays, sendCommands, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_with_a_landmine'
const ROMANIAN_DEADLIFT = '2B4B7310'
const WITHOUT_HEVY = 'user_without_hevy'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

// Strength twice a week and a gym, so the plan holds strength sessions with weights.
const withStrength = async (userId: string) => {
  const id = uuidv7()
  await sendCommands(environment, clerk, userId, [
    command('answerConsent', {
      consent: 'health data',
      agreed: true,
      wording: 1,
    }),
    command('setAvailability', {
      hoursPerWeek: 6,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'thursday', times: ['evening'] },
        { day: 'sunday', times: ['morning'] },
      ],
      doubleDays: ['tuesday', 'thursday'],
      gymAccess: true,
    }),
    command('draftSeasonPlan', { id, startsOn: today() }),
    command('approveSeasonPlan', { id }),
  ])
  return Athlete.parse(await (await athletes.as(userId, '/v1/me')).json()).id
}

const manual = (input: string) => fetch(input, { redirect: 'manual' })

const connectHevy = async (userId: string) => {
  const started = await athletes.as(userId, '/v1/providers/hevy/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = HevyAuthorization.parse(await started.json())
  const back = await manual((await approveAt(authorizeUrl, manual)).toString())
  const intoApp = new URL(back.headers.get('Location') ?? '').searchParams
  const connected = await athletes.as(userId, '/v1/providers/hevy', {
    method: 'PUT',
    body: JSON.stringify({
      code: intoApp.get('code'),
      state: intoApp.get('state'),
    }),
  })
  expect(HevyConnection.parse(await connected.json()).status).toBe('connected')
}

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
})

const ask = (userId: string, ...calls: { name: string; input: object }[]) =>
  askCoach(environment, clerk, userId, calling(...calls))

describe("the Coach and the athlete's Hevy exercise list", () => {
  it('brings a custom exercise from Hevy into a strength session, sized by the Training Engine, and its Hevy routine follows', async () => {
    const athleteId = await withStrength(USER)
    // A session finished before, whose weights the routine then says.
    await athletes.fake('/_fake/hevy/workouts', {
      startTime: `${inDays(-3)}T17:00:00Z`,
      minutes: 40,
      exercises: [
        {
          exercise_template_id: ROMANIAN_DEADLIFT,
          sets: [{ weight_kg: 60, reps: 6 }],
        },
      ],
    })
    await connectHevy(USER)
    await waitForRows(
      ownerUrl,
      `select 1 from training.activities where athlete_id = '${athleteId}' and provider = 'hevy'`,
      (rows) => rows.length === 1
    )
    await waitForRows(
      ownerUrl,
      `select title from providers.hevy_exercises where athlete_id = '${athleteId}'`,
      (rows) => rows.some(({ title }) => title === FAKE_CUSTOM_EXERCISE.title)
    )
    const [next] = await waitForRows(
      ownerUrl,
      `select key from providers.deliveries where athlete_id = '${athleteId}' and provider = 'hevy' and status = 'sent' order by key`,
      (rows) => rows.length === 2
    )
    const workoutId = workoutIdOf(athleteId, String(next?.key))

    const found = await ask(USER, {
      name: 'hevy_exercises',
      input: { query: 'squat landmin' },
    })
    expect(JSON.parse(found.answer)).toMatchObject({
      listed: true,
      exercises: [
        {
          hevyExerciseId: FAKE_CUSTOM_EXERCISE.id,
          custom: true,
          sizedFrom: 'back-squat',
          needsGym: true,
        },
      ],
    })

    const proposed = await ask(USER, {
      name: 'propose_exercise_change',
      input: {
        workoutId,
        replace: [
          {
            from: 'back-squat',
            to: { hevyExerciseId: FAKE_CUSTOM_EXERCISE.id },
          },
        ],
        add: [],
        remove: [],
      },
    })
    const { proposalId } = JSON.parse(proposed.answer) as {
      proposalId: string
    }
    await sendCommands(environment, clerk, USER, [
      command('approveProposal', { id: proposalId }),
    ])

    const update = UpdatePage.parse(
      await (await athletes.as(USER, '/v1/updates')).json()
    )
    expect(update.seasonPlans?.current?.exerciseLists?.flat()).toContainEqual(
      expect.objectContaining({
        exercise: 'Landmine-Squat',
        name: FAKE_CUSTOM_EXERCISE.title,
        repsInReserve: 2,
      })
    )
    await waitForRows(
      ownerUrl,
      `select 1 from providers.hevy_routines where athlete_id = '${athleteId}' and content like '%${FAKE_CUSTOM_EXERCISE.id}%'`,
      (rows) => rows.length === 1
    )
    const { routines } = (await athletes.fake('/_fake/hevy/routines')) as {
      routines: {
        user: string
        exercises: { exercise_template_id: string; notes: string | null }[]
      }[]
    }
    expect(
      routines
        .flatMap(({ exercises }) => exercises)
        .filter((each) => each.exercise_template_id === ROMANIAN_DEADLIFT)
        .map(({ notes }) => notes)
    ).toContainEqual(expect.stringMatching(/Last time, \d+ \w{3}: 60 kg × 6\./))
    expect(
      routines
        .filter(({ user }) => user === FAKE_HEVY_USER)
        .flatMap(({ exercises }) => exercises)
        .map(({ exercise_template_id }) => exercise_template_id)
    ).toContain(FAKE_CUSTOM_EXERCISE.id)
  })

  it('has no list to search for an athlete without Hevy, who keeps the catalogue', async () => {
    await withStrength(WITHOUT_HEVY)

    const found = await ask(WITHOUT_HEVY, {
      name: 'hevy_exercises',
      input: { query: 'goblet squat' },
    })

    expect(JSON.parse(found.answer)).toEqual({ listed: false, asked: false })
  })
})
