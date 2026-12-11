import { describe, expect, it } from 'vitest'

import { checkInFor } from './check-in'
import { formBetween } from './condition'
import {
  readinessOf as athlete,
  readinessDayBefore as before,
  READINESS_DAY as TODAY,
  wellnessReading as reading,
} from './examples'
import { dayNumber } from './days'
import type { CheckInInput, ReadinessInput, WellnessMeasure } from './inputs'
import { judgeReadiness } from './readiness'

const part = (input: ReadinessInput, name: string) =>
  judgeReadiness(input).parts.find((each) => each.part === name)

describe('judging Readiness', () => {
  it('is ready when every part sits within its usual range', () => {
    expect(judgeReadiness(athlete()).judgement).toBe('ready')
  })

  it('names HRV as missing, never as low, for a device that records none', () => {
    const input = athlete({
      measures: ['sleep duration', 'resting heart rate'],
    })

    expect(judgeReadiness(input).judgement).toBe('ready')
    expect(part(input, 'hrv')).toMatchObject({
      quality: 'missing',
      value: null,
      position: null,
    })
  })

  it('stays ready with one part a little off, since one sign alone is not enough', () => {
    expect(
      judgeReadiness(athlete({ today: { 'resting heart rate': 53 } })).judgement
    ).toBe('ready')
  })

  it('goes easier with two parts off, or one far off', () => {
    expect(
      judgeReadiness(
        athlete({ today: { 'resting heart rate': 53, 'hrv rmssd': 58 } })
      ).judgement
    ).toBe('go-easier')
    expect(
      judgeReadiness(athlete({ today: { 'resting heart rate': 56 } })).judgement
    ).toBe('go-easier')
  })

  it('stays ready after one far-short night alone', () => {
    expect(
      judgeReadiness(athlete({ today: { 'sleep duration': 4 * 3600 } }))
        .judgement
    ).toBe('ready')
  })

  it('stays ready when a very steady resting heart rate sits a beat above its range for days', () => {
    const input = athlete()
    const steady = {
      ...input,
      wellness: input.wellness.map((each) =>
        each.measure !== 'resting heart rate'
          ? each
          : {
              ...each,
              value:
                dayNumber(each.day) >= dayNumber(before(2))
                  ? 52
                  : ([50, 51, 49][dayNumber(each.day) % 3] ?? 50),
            }
      ),
    }

    expect(judgeReadiness(steady).judgement).toBe('ready')
  })

  it('never reads a value above usual as worse, such as a long night or a high HRV', () => {
    expect(
      judgeReadiness(
        athlete({ today: { 'sleep duration': 10 * 3600, 'hrv rmssd': 95 } })
      ).judgement
    ).toBe('ready')
  })

  it('keeps it easy, and says to rest if unwell, when a resting heart rate stays high for days', () => {
    const input = athlete({ today: { 'resting heart rate': 56 } })
    const raised = {
      ...input,
      wellness: input.wellness.map((each) =>
        each.measure === 'resting heart rate' &&
        (each.day === before(1) || each.day === before(2))
          ? { ...each, value: 55 }
          : each
      ),
    }

    const readiness = judgeReadiness(raised)

    expect(readiness.judgement).toBe('easy-only')
    expect(readiness.reasons.map(({ code }) => code)).toContain(
      'rest-if-unwell'
    )
  })

  it('judges nothing with too little history, and says how many more days it needs', () => {
    const input = athlete({ days: 10 })

    expect(judgeReadiness(input).judgement).toBeNull()
    expect(part(input, 'sleep')).toMatchObject({
      quality: 'short-history',
      usualRange: null,
      moreDays: 4,
    })
  })

  it('shows last night’s sleep not yet in as from an earlier day, and does not judge on it', () => {
    const input = athlete({
      today: {
        'sleep duration': null,
        'resting heart rate': null,
        'hrv rmssd': null,
      },
    })

    expect(judgeReadiness(input).judgement).toBeNull()
    expect(part(input, 'sleep')).toMatchObject({
      quality: 'earlier',
      on: before(1),
    })
  })

  it('leaves out a value no body produces', () => {
    const input = athlete()
    const implausible = {
      ...input,
      wellness: input.wellness.map((each) =>
        each.day === TODAY && each.measure === 'resting heart rate'
          ? { ...each, value: 4, plausible: false }
          : each
      ),
    }

    expect(part(implausible, 'resting-heart-rate')).toMatchObject({
      quality: 'earlier',
    })
  })

  it('sets a value against its own device’s usual range, never another’s', () => {
    const input = athlete({ today: { 'hrv rmssd': null } })
    const newDevice = {
      ...input,
      wellness: [...input.wellness, reading(0, 'hrv sdnn', 30, 'health')],
    }

    expect(part(newDevice, 'hrv')).toMatchObject({
      measure: 'hrv sdnn',
      provider: 'health',
      quality: 'short-history',
    })
  })

  it('reads the device with a usual range when a new one sends the same morning', () => {
    const input = athlete()
    const sameMorning = {
      ...input,
      wellness: [...input.wellness, reading(0, 'hrv rmssd', 30, 'a-new-watch')],
    }

    expect(part(sameMorning, 'hrv')).toMatchObject({
      provider: 'intervals.icu',
      quality: 'today',
    })
  })

  it('reads Intervals.icu when both have today, and a phone-only morning against the phone’s own usual range', () => {
    const input = athlete({
      today: { 'sleep duration': null, 'resting heart rate': null },
    })
    // The phone reads a steady 50 minutes less sleep and 4 beats higher, each under its threshold.
    const phone = input.wellness
      .filter(({ measure }) => measure !== 'hrv rmssd')
      .map((each) => ({
        ...each,
        provider: 'apple health',
        value: each.value + (each.measure === 'sleep duration' ? -50 * 60 : 4),
      }))
    const phoneMorning = [
      reading(0, 'sleep duration', 7 * 3600 - 50 * 60, 'apple health'),
      reading(0, 'resting heart rate', 54, 'apple health'),
    ]
    const phoneFirst = {
      ...input,
      wellness: [...input.wellness, ...phone, ...phoneMorning],
    }
    const bothIn = {
      ...phoneFirst,
      wellness: [
        ...phoneFirst.wellness,
        reading(0, 'sleep duration', 7 * 3600),
      ],
    }
    const shortPhone = {
      ...input,
      wellness: [...input.wellness, ...phone.slice(0, 2), ...phoneMorning],
    }

    expect(judgeReadiness(phoneFirst).judgement).toBe('ready')
    expect(part(phoneFirst, 'sleep')).toMatchObject({
      provider: 'apple health',
      position: 'within',
      history: 42,
    })
    expect(part(bothIn, 'sleep')).toMatchObject({
      provider: 'intervals.icu',
      value: 7 * 3600,
    })
    expect(part(shortPhone, 'sleep')).toMatchObject({
      provider: 'apple health',
      quality: 'short-history',
    })
  })

  it('reads the source that can judge when Intervals.icu has too few days', () => {
    const phone = athlete().wellness.map((each) => ({
      ...each,
      provider: 'apple health',
    }))
    const recent = athlete({ days: 5 }).wellness

    const readiness = judgeReadiness({
      ...athlete(),
      wellness: [...phone, ...recent],
    })

    expect(readiness.judgement).not.toBeNull()
    expect(
      readiness.parts
        .slice(0, 3)
        .map(({ provider, quality }) => [provider, quality])
    ).toEqual([
      ['apple health', 'today'],
      ['apple health', 'today'],
      ['apple health', 'today'],
    ])
  })

  it('flags two sources of one morning that truly disagree, but not a small difference or two kinds of HRV', () => {
    const phone = (measure: WellnessMeasure, value: number) =>
      reading(0, measure, value, 'apple health')
    const input = athlete()
    const disagreeing = {
      ...input,
      wellness: [
        ...input.wellness,
        phone('sleep duration', 7 * 3600 + 61 * 60),
        phone('resting heart rate', 56),
        phone('hrv sdnn', 20),
      ],
    }
    const close = {
      ...input,
      wellness: [
        ...input.wellness,
        phone('sleep duration', 7 * 3600 + 59 * 60),
        phone('resting heart rate', 55),
      ],
    }

    expect(part(disagreeing, 'sleep')).toMatchObject({
      provider: 'intervals.icu',
      disagreement: { provider: 'apple health', value: 7 * 3600 + 61 * 60 },
    })
    expect(part(disagreeing, 'resting-heart-rate')?.disagreement).toEqual({
      provider: 'apple health',
      value: 56,
    })
    expect(part(disagreeing, 'hrv')).not.toHaveProperty('disagreement')
    expect(judgeReadiness(disagreeing).judgement).toBe('ready')
    expect(
      judgeReadiness(close).parts.filter((each) => 'disagreement' in each)
    ).toEqual([])
  })

  it('takes Form as the Athlete woke, the end of yesterday, counting no day before the first Activity', () => {
    expect(
      formBetween(
        [{ day: before(2), trainingLoad: 100 }],
        before(4),
        before(1)
      ).map(({ day }) => day)
    ).toEqual([before(2), before(1)])
    expect(part(athlete({ formToday: -30 }), 'form')).toMatchObject({
      value: -30,
      on: TODAY,
      quality: 'today',
      position: 'below',
    })
  })
})

// A hard Workout today, with no Interruption or pain, unless the test says otherwise.
const today = (
  readiness: ReadinessInput,
  day: Partial<Omit<CheckInInput, 'readiness'>> = {}
): CheckInInput => ({
  readiness,
  workouts: [{ kind: 'hard' }],
  interruptions: [],
  painReports: [],
  ...day,
})

describe('asking a Check-in', () => {
  const hrvOff = athlete({ today: { 'hrv rmssd': 58 } })

  it('asks only about the part in doubt on a hard day one answer could ease', () => {
    expect(checkInFor(today(hrvOff))?.questions).toEqual([
      'perceived-readiness',
    ])
    expect(
      judgeReadiness({
        ...hrvOff,
        checkIn: [{ question: 'perceived-readiness', answer: 'worse' }],
      }).judgement
    ).toBe('go-easier')
  })

  it('asks nothing when every part is clear, or when no answer could move the word', () => {
    expect(checkInFor(today(athlete()))).toBeNull()
    expect(
      checkInFor(today(athlete({ today: { 'sleep duration': null } })))
    ).toBeNull()
    expect(
      checkInFor(today(athlete({ today: { 'resting heart rate': 56 } })))
    ).toBeNull()
  })

  it('asks nothing on a rest or easy day, a Goal Event’s day, or under a Restriction', () => {
    expect(checkInFor(today(hrvOff, { workouts: [] }))).toBeNull()
    expect(
      checkInFor(today(hrvOff, { workouts: [{ kind: 'easy' }] }))
    ).toBeNull()
    expect(
      checkInFor(
        today(hrvOff, { workouts: [{ kind: 'long' }, { kind: 'goal-event' }] })
      )
    ).toBeNull()
    expect(
      checkInFor(
        today(hrvOff, {
          painReports: [
            {
              id: 'pain',
              reportedOn: before(1),
              area: 'knee',
              severity: 'mild',
              changesMovement: false,
            },
          ],
        })
      )
    ).toBeNull()
  })

  it('never lets feeling worse decide alone, nor count twice', () => {
    const worse = (input: ReadinessInput) =>
      judgeReadiness({
        ...input,
        checkIn: [
          { question: 'soreness', answer: 'worse' },
          { question: 'motivation', answer: 'worse' },
        ],
      }).judgement

    expect(worse(athlete())).toBe('ready')
    expect(worse(hrvOff)).toBe('go-easier')
  })

  it('never lets feeling better lift what was measured', () => {
    const easier = athlete({
      today: { 'resting heart rate': 53, 'hrv rmssd': 58 },
    })

    expect(
      judgeReadiness({
        ...easier,
        checkIn: [{ question: 'perceived-readiness', answer: 'better' }],
      }).judgement
    ).toBe('go-easier')
  })
})
