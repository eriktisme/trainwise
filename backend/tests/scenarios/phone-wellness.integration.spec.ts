import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type CommandPayload,
  TIME_ZONE_HEADER,
  UpdatePage,
} from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { command, daysFrom, sendCommands, today } from '@/tests/season-plans'

// Pinned once, so a run across midnight in UTC still answers the day it set up.
const DAY = today()
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection

// In UTC, since with no zone the Athlete's today is the furthest east, a day ahead after 10:00 UTC.
const updateOf = async (userId: string) =>
  UpdatePage.parse(
    await (
      await fetch(`${environment.services.api?.url}/v1/updates`, {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
          [TIME_ZONE_HEADER]: 'UTC',
        },
      })
    ).json()
  )

// Three usual weeks up to today, as the phone works them out from Apple Health.
const phoneWeeks = (sleepToday = 26_000): CommandPayload<'recordWellness'> => ({
  provider: 'apple health',
  values: Array.from({ length: 22 }, (_, i) => [
    {
      day: daysFrom(DAY, i - 21),
      measure: 'sleep duration' as const,
      value: i === 21 ? sleepToday : 26_000 + (i % 4) * 600,
    },
    {
      day: daysFrom(DAY, i - 21),
      measure: 'resting heart rate' as const,
      value: 50 + (i % 3),
    },
    {
      day: daysFrom(DAY, i - 21),
      measure: 'hrv sdnn' as const,
      value: 70 + (i % 5),
    },
  ]).flat(),
})

const send = (userId: string, payload: CommandPayload<'recordWellness'>) =>
  sendCommands(environment, clerk, userId, [command('recordWellness', payload)])

const partOf = (page: UpdatePage, name: string) =>
  page.readiness?.parts.find(({ part }) => part === name)

const phoneValuesOf = (page: UpdatePage) =>
  page.wellness
    ?.flatMap(({ day, values }) => values.map((each) => ({ day, ...each })))
    .filter(({ provider }) => provider === 'apple health')

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  worker = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(async () => {
  await worker.close()
})

describe('Wellness from the phone', () => {
  it('gives an Athlete with only Apple Health a Readiness that names it, keeps a repeat once and a correction over it, and stays theirs', async () => {
    const first = command('recordWellness', {
      ...phoneWeeks(),
      values: [
        ...phoneWeeks().values,
        { day: daysFrom(DAY, -22), measure: 'resting heart rate', value: 4 },
      ],
    })
    const corrected = command('recordWellness', {
      provider: 'apple health',
      values: [{ day: DAY, measure: 'sleep duration', value: 26_600 }],
    })

    const answers = await sendCommands(environment, clerk, 'user_phone_only', [
      first,
      first,
      corrected,
    ])
    await send('user_phone_other', phoneWeeks(20_000))
    const page = await updateOf('user_phone_only')

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(page.readiness?.judgement).not.toBeNull()
    expect(partOf(page, 'sleep')).toMatchObject({
      provider: 'apple health',
      value: 26_600,
      quality: 'today',
    })
    expect(partOf(page, 'hrv')).toMatchObject({
      measure: 'hrv sdnn',
      provider: 'apple health',
    })
    expect(
      phoneValuesOf(page)?.filter(
        ({ day, measure }) => day === DAY && measure === 'sleep duration'
      )
    ).toMatchObject([{ value: 26_600 }])
  })

  it('keeps both sources of one night, reads Intervals.icu’s, and flags a real disagreement but not a small one', async () => {
    await worker.asUser('user_two_sources', async (user) =>
      recordWellnessFrom(
        await signIn(user),
        { provider: 'intervals.icu', account: 'i100001' },
        { window: { oldest: daysFrom(DAY, -21), newest: DAY }, at: new Date() },
        Array.from({ length: 22 }, (_, i) => ({
          day: daysFrom(DAY, i - 21),
          measures: {
            'sleep duration': 26_000 + (i % 4) * 600,
            'resting heart rate': 48 + (i % 3),
            'hrv rmssd': 60 + (i % 5),
          },
        }))
      )
    )
    const intervalsToday = 26_000 + (21 % 4) * 600

    await send('user_two_sources', {
      provider: 'apple health',
      values: [
        { day: DAY, measure: 'sleep duration', value: intervalsToday + 5400 },
        { day: DAY, measure: 'resting heart rate', value: 50 },
      ],
    })
    const page = await updateOf('user_two_sources')

    expect(partOf(page, 'sleep')).toMatchObject({
      provider: 'intervals.icu',
      value: intervalsToday,
      disagreement: { provider: 'apple health', value: intervalsToday + 5400 },
    })
    expect(partOf(page, 'resting-heart-rate')).toMatchObject({
      provider: 'intervals.icu',
    })
    expect(partOf(page, 'resting-heart-rate')).not.toHaveProperty(
      'disagreement'
    )
    expect(
      page.wellness
        ?.find(({ day }) => day === DAY)
        ?.values.filter(({ measure }) => measure === 'sleep duration')
        .map(({ provider }) => provider)
        .toSorted()
    ).toEqual(['apple health', 'intervals.icu'])
  })

  it('refuses a day after the Athlete’s today, and keeps none of its batch', async () => {
    const answers = await send('user_phone_ahead', {
      provider: 'apple health',
      values: [
        { day: DAY, measure: 'sleep duration', value: 25_000 },
        { day: daysFrom(DAY, 2), measure: 'sleep duration', value: 25_000 },
      ],
    })

    expect(answers).toMatchObject([
      { status: 'refused', reason: 'wellness in the future' },
    ])
    expect(phoneValuesOf(await updateOf('user_phone_ahead'))).toEqual([])
  })
})
