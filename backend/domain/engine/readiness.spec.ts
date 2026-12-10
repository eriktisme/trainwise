import { describe, expect, it } from 'vitest'

import { checkInFor } from './check-in'
import { formBetween } from './condition'
import { dayNumber, dayOf } from './days'
import type {
  CheckInInput,
  ReadinessInput,
  WellnessMeasure,
  WellnessReading,
} from './inputs'
import { judgeReadiness } from './readiness'

const TODAY = '2027-03-01'
const before = (days: number) => dayOf(dayNumber(TODAY) - days)

// Sleep about 7 hours, a resting heart rate about 50 and HRV about 65, each varying a little from day to day.
const USUAL: Readonly<Record<WellnessMeasure, [number, number]>> = {
  'sleep duration': [7 * 3600, 1800],
  'resting heart rate': [50, 2],
  'hrv rmssd': [65, 5],
  'hrv sdnn': [80, 6],
}
const WAVE = [-1, -0.5, 0, 0.5, 1]

const reading = (
  back: number,
  measure: WellnessMeasure,
  value: number,
  provider = 'intervals.icu'
): WellnessReading => ({
  day: before(back),
  measure,
  value,
  provider,
  plausible: true,
})

const history = (
  measure: WellnessMeasure,
  days = 42,
  provider?: string
): WellnessReading[] =>
  Array.from({ length: days }, (_, i) =>
    reading(
      i + 1,
      measure,
      USUAL[measure][0] + USUAL[measure][1] * (WAVE[i % WAVE.length] ?? 0),
      provider
    )
  )

const MEASURED: readonly WellnessMeasure[] = [
  'sleep duration',
  'resting heart rate',
  'hrv rmssd',
]

/** An Athlete with six weeks of usual days and Form; `today` sets this morning's values, the usual middle otherwise. */
const athlete = ({
  today = {},
  measures = MEASURED,
  days = 42,
  formToday = 0,
}: {
  today?: Partial<Record<WellnessMeasure, number | null>>
  measures?: readonly WellnessMeasure[]
  days?: number
  formToday?: number
} = {}): ReadinessInput => ({
  today: TODAY,
  wellness: measures.flatMap((measure) => {
    const value =
      today[measure] === undefined ? USUAL[measure][0] : today[measure]
    return [
      ...history(measure, days),
      ...(value === null ? [] : [reading(0, measure, value)]),
    ]
  }),
  form: [
    { day: before(1), form: formToday },
    ...Array.from({ length: 42 }, (_, i) => ({
      day: before(i + 2),
      form: 5 * (WAVE[i % WAVE.length] ?? 0),
    })),
  ],
})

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
