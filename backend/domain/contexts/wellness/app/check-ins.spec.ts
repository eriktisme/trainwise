import { describe, expect, it } from 'vitest'

import type { CheckInInput, ReadinessInput } from '@/domain/engine'

import {
  type CheckInStore,
  recordCheckIn,
  type StoredCheckIn,
} from './check-ins'
import { readinessToday, type ReadinessPorts } from './readiness'

const DAY = '2027-03-01'

const memoryCheckIns = (kept: StoredCheckIn[] = []): CheckInStore => ({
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

const PAIN = {
  id: 'pain',
  area: 'knee',
  severity: 'mild',
  changesMovement: false,
} as const

const answering = (kept: StoredCheckIn[], reported: string[] = []) => ({
  checkIns: memoryCheckIns(kept),
  reportPain: async (pain: { id: string }) => {
    reported.push(pain.id)
  },
  timeZone: 'Europe/Amsterdam',
})

describe('answering a Check-in', () => {
  it('keeps each answer made before its day ended where the Athlete is, with those given before', async () => {
    const kept = [asked()]

    const late = await recordCheckIn(
      answering(kept),
      { day: DAY, answers: [{ question: 'energy', answer: 'worse' }] },
      new Date('2027-03-01T22:30:00Z')
    )
    const merged = await recordCheckIn(
      answering(kept),
      { day: DAY, answers: [{ question: 'soreness', answer: 'usual' }] },
      new Date('2027-03-01T22:50:00Z')
    )

    expect([late.status, merged.status]).toEqual(['accepted', 'accepted'])
    expect(kept[0]?.answers).toEqual([
      { question: 'energy', answer: 'worse' },
      { question: 'soreness', answer: 'usual' },
    ])
  })

  it('refuses an answer made after its day, or to a question not asked, with a reason the phone shows', async () => {
    const kept = [asked()]

    const expired = await recordCheckIn(
      answering(kept),
      { day: DAY, answers: [{ question: 'energy', answer: 'worse' }] },
      new Date('2027-03-01T23:30:00Z')
    )
    const unasked = await recordCheckIn(
      answering(kept),
      { day: DAY, answers: [{ question: 'motivation', answer: 'worse' }] },
      new Date('2027-03-01T08:00:00Z')
    )

    expect(expired).toEqual({
      status: 'refused',
      reason: 'check-in expired',
      message: expect.any(String),
    })
    expect(unasked).toMatchObject({ reason: 'question not asked' })
    expect(kept[0]?.answers).toEqual([])
  })

  it('passes soreness that hurts to the pain rule, even once the Check-in has expired', async () => {
    const reported: string[] = []

    const answer = await recordCheckIn(
      answering([asked()], reported),
      {
        day: DAY,
        answers: [{ question: 'soreness', answer: 'it-hurts' }],
        pain: PAIN,
      },
      new Date('2027-03-02T09:00:00Z')
    )

    expect(answer.status).toBe('accepted')
    expect(reported).toEqual(['pain'])
  })
})

// Every part usual for three weeks, then this morning's HRV a little low, which one answer could tip.
const borderline = (sleptToday: boolean): ReadinessInput['wellness'] =>
  Array.from({ length: 22 }, (_, i) => {
    const day = new Date(Date.parse(DAY) - (21 - i) * 86_400_000)
      .toISOString()
      .slice(0, 10)
    const reading = (measure: 'sleep duration' | 'hrv rmssd', value: number) =>
      ({ day, measure, value, provider: 'intervals', plausible: true }) as const
    return [
      ...(i === 21 && !sleptToday
        ? []
        : [reading('sleep duration', 26_000 + (i % 4) * 600)]),
      reading('hrv rmssd', i === 21 ? 58 : 60 + (i % 5)),
    ]
  }).flat()

const deciding = (
  kept: StoredCheckIn[],
  wellness: ReadinessInput['wellness'],
  day: Omit<CheckInInput, 'readiness'>
): ReadinessPorts => ({
  store: { storedOn: async () => undefined, store: async () => undefined },
  wellnessOf: async () =>
    [...new Set(wellness.map(({ day: on }) => on))].map((on) => ({
      day: on,
      values: wellness
        .filter((each) => each.day === on)
        .map(({ measure, value, provider, plausible }) => ({
          measure,
          value,
          provider,
          plausible,
          unit: '',
        })),
    })),
  loadsBetween: async () => [],
  checkIns: memoryCheckIns(kept),
  checkInDay: async () => day,
})

const HARD_DAY = {
  workouts: [{ kind: 'hard' as const }],
  interruptions: [],
  painReports: [],
}
const MORNING = { now: new Date(`${DAY}T07:00:00Z`), timeZone: 'UTC' }

describe('deciding a Check-in', () => {
  it('waits for the night, unless the app opens first, then keeps what it decided for the day', async () => {
    const kept: StoredCheckIn[] = []

    const noNight = await readinessToday(
      deciding(kept, borderline(false), HARD_DAY),
      { ...MORNING, deciding: 'night-arrived' }
    )
    const night = await readinessToday(
      deciding(kept, borderline(true), HARD_DAY),
      { ...MORNING, deciding: 'night-arrived' }
    )
    const restDay = await readinessToday(
      deciding(kept, borderline(true), { ...HARD_DAY, workouts: [] }),
      { ...MORNING, deciding: 'app-opened' }
    )

    expect(noNight.checkIn).toBeUndefined()
    expect(night.checkIn?.questions).toContain('perceived-readiness')
    expect(restDay.checkIn).toEqual(night.checkIn)
    expect(kept).toHaveLength(1)
  })
})
