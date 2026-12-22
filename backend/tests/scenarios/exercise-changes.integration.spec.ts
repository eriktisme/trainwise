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
import { EXERCISES, type ExerciseKey } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  FAKE_CUSTOM_EXERCISE,
  FAKE_HEVY_USER,
} from '@/tests/fake-intervals/hevy'
import { importing } from '@/tests/importing'
import { approveAt } from '@/tests/intervals'
import { waitForRows } from '@/tests/jobs'
import { command, sendCommands, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_changing_a_session'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

const manual = (input: string) => fetch(input, { redirect: 'manual' })

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
})

// Strength twice a week and a gym, with Hevy connected and its Exercise List read.
const athleteWithHevy = async () => {
  const id = uuidv7()
  await sendCommands(environment, clerk, USER, [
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
  const athleteId = Athlete.parse(
    await (await athletes.as(USER, '/v1/me')).json()
  ).id
  const started = await athletes.as(USER, '/v1/providers/hevy/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = HevyAuthorization.parse(await started.json())
  const back = await manual((await approveAt(authorizeUrl, manual)).toString())
  const intoApp = new URL(back.headers.get('Location') ?? '').searchParams
  const connected = await athletes.as(USER, '/v1/providers/hevy', {
    method: 'PUT',
    body: JSON.stringify({
      code: intoApp.get('code'),
      state: intoApp.get('state'),
    }),
  })
  expect(HevyConnection.parse(await connected.json()).status).toBe('connected')
  const [next] = await waitForRows(
    ownerUrl,
    `select key from providers.deliveries where athlete_id = '${athleteId}' and provider = 'hevy' and status = 'sent' order by key`,
    (rows) => rows.length === 2
  )
  return { athleteId, workoutId: workoutIdOf(athleteId, String(next?.key)) }
}

const update = async () =>
  UpdatePage.parse(await (await athletes.as(USER, '/v1/updates')).json())

describe('changing a strength Workout by hand', () => {
  it('swaps an exercise and changes another’s sets at once, and the Workout’s Hevy routine follows; one TrainWise refuses says why', async () => {
    const { athleteId, workoutId } = await athleteWithHevy()
    const before = await update()
    const version = before.seasonPlans?.current
    const workout = version?.phases
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts)
      .find(({ id }) => id === workoutId)
    const planned = version?.exerciseLists?.[workout?.exerciseList ?? -1] ?? []
    expect(before.exerciseList?.exercises).toContainEqual(
      expect.objectContaining({ id: FAKE_CUSTOM_EXERCISE.id })
    )
    const edits = planned.map(({ exercise }) => ({
      from: exercise,
      to: null,
      sets: null,
      each: null,
    }))

    const [refused] = await sendCommands(environment, clerk, USER, [
      command('changeWorkoutExercises', {
        workoutId,
        exercises: edits.map((each, i) =>
          i === 0 ? { ...each, to: 'not-in-the-list' } : each
        ),
      }),
    ])
    const [accepted] = await sendCommands(environment, clerk, USER, [
      command('changeWorkoutExercises', {
        workoutId,
        exercises: edits.map((each, i) =>
          i === 0
            ? { ...each, to: FAKE_CUSTOM_EXERCISE.id }
            : i === 1
              ? { ...each, sets: 4 }
              : each
        ),
      }),
    ])

    expect(refused).toMatchObject({
      status: 'refused',
      reason: 'exercise not in list',
    })
    expect(accepted?.status).toBe('accepted')
    const after = await update()
    expect(after.exerciseChanges).toEqual([
      expect.objectContaining({
        workoutId,
        changed: expect.arrayContaining([
          expect.objectContaining({
            name: FAKE_CUSTOM_EXERCISE.title,
            hevyTemplateId: FAKE_CUSTOM_EXERCISE.id,
            sizedFrom: 'back-squat',
          }),
          expect.objectContaining({ exercise: planned[1]?.exercise, sets: 4 }),
        ]),
      }),
    ])
    await waitForRows(
      ownerUrl,
      `select 1 from providers.hevy_routines where athlete_id = '${athleteId}' and content like '%${FAKE_CUSTOM_EXERCISE.id}%'`,
      (rows) => rows.length === 1
    )
    const { routines } = (await athletes.fake('/_fake/hevy/routines')) as {
      routines: {
        user: string
        exercises: { exercise_template_id: string; sets: unknown[] }[]
      }[]
    }
    const sent = routines
      .filter(({ user }) => user === FAKE_HEVY_USER)
      .find(({ exercises }) =>
        exercises.some(
          ({ exercise_template_id }) =>
            exercise_template_id === FAKE_CUSTOM_EXERCISE.id
        )
      )
    expect(sent?.exercises[1]?.sets).toHaveLength(4)
  })

  it('plans the next Draft with the exercises the athlete likes and never one they avoid, and says so', async () => {
    const before = await update()
    const version = before.seasonPlans?.current
    const strength = version?.phases
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts)
      .find(({ exerciseList }) => exerciseList !== undefined)
    const avoided = version?.exerciseLists?.[
      strength?.exerciseList ?? -1
    ]?.find(({ exercise }) =>
      before.exerciseList?.exercises.some(
        ({ id }) => id === EXERCISES[exercise as ExerciseKey]?.hevyTemplateId
      )
    )?.exercise as ExerciseKey | undefined
    const avoidedId =
      avoided === undefined ? '' : (EXERCISES[avoided].hevyTemplateId ?? '')

    const answers = await sendCommands(environment, clerk, USER, [
      command('markExercise', {
        hevyTemplateId: FAKE_CUSTOM_EXERCISE.id,
        mark: 'like',
      }),
      command('markExercise', { hevyTemplateId: avoidedId, mark: 'avoid' }),
    ])
    const id = uuidv7()
    await sendCommands(environment, clerk, USER, [
      command('draftSeasonPlan', { id, startsOn: today() }),
    ])

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    const after = await update()
    expect(
      after.exerciseMarks?.map(({ hevyTemplateId, mark }) => [
        hevyTemplateId,
        mark,
      ])
    ).toEqual([
      [FAKE_CUSTOM_EXERCISE.id, 'like'],
      [avoidedId, 'avoid'],
    ])
    const draft = after.seasonPlans?.draft
    const planned = (draft?.exerciseLists ?? []).flat()
    expect(planned.map(({ exercise }) => exercise)).not.toContain(avoided)
    expect(planned).toContainEqual(
      expect.objectContaining({ hevyTemplateId: FAKE_CUSTOM_EXERCISE.id })
    )
    expect(draft?.changes).toContainEqual(
      expect.objectContaining({ kind: 'exercises' })
    )
  })
})
