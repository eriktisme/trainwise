import { describe, expect, it } from 'vitest'

import type { CheckInInput, ReadinessInput } from '@/domain/engine'
import { READINESS_DAY, readinessOf } from '@/domain/engine/examples'

import {
  type CheckInStore,
  recordCheckIn,
  type StoredCheckIn,
} from './check-ins'
import { readinessToday } from './readiness'

const DAY = READINESS_DAY

const memoryCheckIns = (kept: StoredCheckIn[]): CheckInStore => ({
  on: async (day) => kept.find((each) => each.day === day),
  decide: async ({ day, questions, doubts, answers }) => {
    const found = kept.find((each) => each.day === day)
    if (found !== undefined) return found
    kept.push({ day, questions, doubts, answers })
    return { day, questions, doubts, answers }
  },
  answer: async (day, answers) => {
    const at = kept.findIndex((each) => each.day === day)
    const found = kept[at]
    if (found !== undefined) kept[at] = { ...found, answers }
  },
})

const asked = (): StoredCheckIn => ({
  day: DAY,
  questions: ['energy', 'soreness'],
  doubts: [{ part: 'sleep', why: 'off' }],
  answers: [],
})

// Made in Amsterdam, an hour ahead of UTC, so 23:30 UTC is already the next day there.
const answer = (
  kept: StoredCheckIn[],
  answers: Parameters<typeof recordCheckIn>[1]['answers'],
  madeAt: string,
  reported: string[] = []
) =>
  recordCheckIn(
    {
      checkIns: memoryCheckIns(kept),
      reportPain: async ({ id }: { id: string }) => {
        reported.push(id)
      },
      timeZone: 'Europe/Amsterdam',
    },
    {
      day: DAY,
      answers,
      ...(answers.some(({ answer: a }) => a === 'it-hurts')
        ? { pain: { id: 'pain' } }
        : {}),
    },
    new Date(`${DAY}T${madeAt}Z`)
  )

const said = (kept: StoredCheckIn[]) =>
  kept[0]?.answers.map(({ question, answer: a }) => `${question} ${a}`)

describe('answering a Check-in', () => {
  it('keeps each answer made last, with those given before, from either phone', async () => {
    const kept = [asked()]

    await answer(kept, [{ question: 'energy', answer: 'worse' }], '22:30:00')
    await answer(kept, [{ question: 'soreness', answer: 'usual' }], '22:40:00')
    await answer(kept, [{ question: 'energy', answer: 'better' }], '22:00:00')

    expect(said(kept)).toEqual(['energy worse', 'soreness usual'])
  })

  it('refuses an answer made after its day where the Athlete is, or to a question not asked, with a reason the phone shows', async () => {
    const kept = [asked()]

    const expired = await answer(
      kept,
      [{ question: 'energy', answer: 'worse' }],
      '23:30:00'
    )
    const unasked = await answer(
      kept,
      [{ question: 'motivation', answer: 'worse' }],
      '08:00:00'
    )

    expect(expired).toEqual({
      status: 'refused',
      reason: 'check-in expired',
      message: expect.any(String),
    })
    expect(unasked).toMatchObject({ reason: 'question not asked' })
    expect(said(kept)).toEqual([])
  })

  it('passes soreness that hurts to the pain rule, even once the Check-in has expired', async () => {
    const reported: string[] = []

    const late = await answer(
      [asked()],
      [{ question: 'soreness', answer: 'it-hurts' }],
      '23:30:00',
      reported
    )

    expect(late.status).toBe('accepted')
    expect(reported).toEqual(['pain'])
  })
})

// This morning's HRV a little low, one part off an answer could tip, with or without last night's sleep in.
const morning = (slept: boolean): ReadinessInput => {
  const input = readinessOf({ today: { 'hrv rmssd': 58 } })
  return {
    ...input,
    wellness: input.wellness.filter(
      ({ day, measure }) => slept || day !== DAY || measure !== 'sleep duration'
    ),
  }
}

const decide = (
  kept: StoredCheckIn[],
  input: ReadinessInput,
  deciding: 'night-arrived' | 'app-opened'
) =>
  readinessToday(
    {
      store: { storedOn: async () => undefined, store: async () => undefined },
      wellnessOf: async () =>
        [...new Set(input.wellness.map(({ day }) => day))].map((day) => ({
          day,
          values: input.wellness
            .filter((each) => each.day === day)
            .map((each) => ({ ...each, unit: '' })),
        })),
      loadsBetween: async () => [],
      checkIns: memoryCheckIns(kept),
      checkInDay: async (): Promise<Omit<CheckInInput, 'readiness'>> => ({
        workouts: [{ kind: 'hard' }],
        interruptions: [],
        painReports: [],
      }),
    },
    { now: new Date(`${DAY}T07:00:00Z`), timeZone: 'UTC', deciding }
  )

describe('deciding a Check-in', () => {
  it('leaves the day open through a background Update before the night, then asks once the night arrives, and keeps that', async () => {
    const kept: StoredCheckIn[] = []

    const overnight = await decide(kept, morning(false), 'night-arrived')
    const night = await decide(kept, morning(true), 'night-arrived')
    const opened = await decide(kept, readinessOf(), 'app-opened')

    expect(overnight.checkIn).toBeUndefined()
    expect(night.checkIn?.questions).toContain('perceived-readiness')
    expect(opened.checkIn).toEqual(night.checkIn)
  })

  it('never keeps a decision made with too little to judge', async () => {
    const kept: StoredCheckIn[] = []

    await decide(kept, readinessOf({ measures: [] }), 'app-opened')

    expect(kept).toEqual([])
  })
})
