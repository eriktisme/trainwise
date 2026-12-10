import type { Readiness, ReadinessPart, WellnessDay } from '@repo/contracts'

/*
 * Made-up Athletes' Readiness, for the gallery and the specs: the mornings
 * the golden Synthetic Athletes in the engine's readiness scenario have, one
 * of each kind the screens must show.
 */

const HOUR = 3600

const part = (
  name: string,
  fields: Partial<ReadinessPart> & Pick<ReadinessPart, 'quality'>
): ReadinessPart => ({
  part: name,
  measure: null,
  provider: name === 'form' ? null : 'intervals.icu',
  value: null,
  on: null,
  usualRange: null,
  position: null,
  moreDays: 0,
  ...fields,
})

const today = (
  name: string,
  day: string,
  value: number,
  low: number,
  high: number,
  position: 'within' | 'above' | 'below'
) =>
  part(name, {
    quality: 'today',
    value,
    on: day,
    usualRange: { low, high },
    position,
    measure:
      name === 'sleep'
        ? 'sleep duration'
        : name === 'hrv'
          ? 'hrv rmssd'
          : name === 'form'
            ? null
            : 'resting heart rate',
  })

const at = (day: string, time: string) => `${day}T${time}:00.000Z`

export type SampleName =
  | 'ready'
  | 'go-easier'
  | 'easy-only'
  | 'novice'
  | 'first-weeks'
  | 'no-wellness'
  | 'checked-in'

/** Each made-up Athlete's Readiness on `day`, and on `earlier` for a value from an earlier day. */
export const sampleReadiness = (
  day: string,
  earlier: string
): Readonly<Record<SampleName, Readiness>> => ({
  ready: {
    day,
    workedOutAt: at(day, '06:31'),
    judgement: 'ready',
    reasons: [
      { code: 'far-off', params: { part: 'sleep', position: 'below' } },
    ],
    parts: [
      today('sleep', day, 5.2 * HOUR, 6.1 * HOUR, 8.6 * HOUR, 'below'),
      today('resting-heart-rate', day, 46, 44, 50, 'within'),
      today('hrv', day, 70, 61.3, 79.6, 'within'),
      today('form', day, -22, -30, -12.5, 'within'),
    ],
  },
  'go-easier': {
    day,
    workedOutAt: at(day, '06:40'),
    judgement: 'go-easier',
    reasons: [
      {
        code: 'off',
        params: { part: 'resting-heart-rate', position: 'above' },
      },
      { code: 'off', params: { part: 'hrv', position: 'below' } },
    ],
    parts: [
      today('sleep', day, 7.8 * HOUR, 6.2 * HOUR, 8.2 * HOUR, 'within'),
      today('resting-heart-rate', day, 50, 44, 49, 'above'),
      today('hrv', day, 59, 63, 76.8, 'below'),
      today('form', day, -16.8, -29.1, -17.9, 'above'),
    ],
  },
  'easy-only': {
    day,
    workedOutAt: at(day, '06:52'),
    judgement: 'easy-only',
    reasons: [
      {
        code: 'far-off',
        params: { part: 'resting-heart-rate', position: 'above' },
      },
      { code: 'held-off', params: { part: 'resting-heart-rate', days: 3 } },
      { code: 'off', params: { part: 'hrv', position: 'below' } },
      { code: 'rest-if-unwell', params: {} },
    ],
    parts: [
      today('sleep', day, 7.9 * HOUR, 6.3 * HOUR, 8.3 * HOUR, 'within'),
      today('resting-heart-rate', day, 55, 45, 50, 'above'),
      today('hrv', day, 46, 54, 80, 'below'),
      today('form', day, -10.2, -18.8, -8.6, 'within'),
    ],
  },
  novice: {
    day,
    workedOutAt: at(day, '07:05'),
    judgement: 'ready',
    reasons: [],
    parts: [
      part('sleep', {
        quality: 'earlier',
        measure: 'sleep duration',
        value: 6.8 * HOUR,
        on: earlier,
        usualRange: { low: 5.9 * HOUR, high: 7.8 * HOUR },
        position: 'within',
      }),
      today('resting-heart-rate', day, 57, 56, 60, 'within'),
      part('hrv', { quality: 'missing', provider: null }),
      today('form', day, -13.7, -19.2, -11.1, 'within'),
    ],
  },
  'first-weeks': {
    day,
    workedOutAt: at(day, '06:45'),
    judgement: null,
    reasons: [{ code: 'too-little-to-judge', params: {} }],
    parts: [
      part('sleep', {
        quality: 'short-history',
        measure: 'sleep duration',
        value: 6.4 * HOUR,
        on: day,
        moreDays: 9,
      }),
      part('resting-heart-rate', {
        quality: 'short-history',
        measure: 'resting heart rate',
        value: 48,
        on: day,
        moreDays: 9,
      }),
      part('hrv', {
        quality: 'short-history',
        measure: 'hrv rmssd',
        value: 72,
        on: day,
        moreDays: 12,
      }),
      part('form', {
        quality: 'short-history',
        value: -7.7,
        on: day,
        moreDays: 11,
      }),
    ],
  },
  'checked-in': {
    day,
    workedOutAt: at(day, '07:12'),
    judgement: 'go-easier',
    reasons: [
      { code: 'off', params: { part: 'sleep', position: 'below' } },
      { code: 'felt-worse', params: { part: 'energy' } },
    ],
    parts: [
      today('sleep', day, 5.6 * HOUR, 6.2 * HOUR, 8.2 * HOUR, 'below'),
      today('resting-heart-rate', day, 47, 44, 49, 'within'),
      today('hrv', day, 68, 63, 76.8, 'within'),
      today('form', day, -20, -29.1, -17.9, 'within'),
      part('energy', {
        quality: 'today',
        provider: null,
        on: day,
        answer: 'worse',
      }),
      part('motivation', {
        quality: 'today',
        provider: null,
        on: day,
        answer: 'usual',
      }),
    ],
  },
  'no-wellness': {
    day,
    workedOutAt: at(day, '06:30'),
    judgement: null,
    reasons: [{ code: 'too-little-to-judge', params: {} }],
    parts: [
      part('sleep', { quality: 'missing', provider: null }),
      part('resting-heart-rate', { quality: 'missing', provider: null }),
      part('hrv', { quality: 'missing', provider: null }),
      today('form', day, -9, -20, -6, 'within'),
    ],
  },
})

/** A week of HRV and resting heart rate up to `days`' last, with a gap and a value no body produces. */
export const sampleWellness = (days: readonly string[]): WellnessDay[] => {
  const hrv = [66, 64, null, 61, 63, 60, 59]
  const rhr = [46, 47, null, 48, 300, 49, 50]
  return days.flatMap((day, index) => {
    const values: WellnessDay['values'] = []
    const h = hrv[index]
    const r = rhr[index]
    if (h !== null && h !== undefined)
      values.push({
        measure: 'hrv rmssd',
        value: h,
        plausible: true,
        provider: 'intervals.icu',
      })
    if (r !== null && r !== undefined)
      values.push({
        measure: 'resting heart rate',
        value: r,
        plausible: r < 250,
        provider: 'intervals.icu',
      })
    values.push({
      measure: 'sleep duration',
      value: (7 + index * 0.1) * HOUR,
      plausible: true,
      provider: 'intervals.icu',
    })
    return values.length === 0 ? [] : [{ day, values }]
  })
}

/** A sample as the phone's database row holds it. */
export const sampleRow = (readiness: Readiness) => ({
  id: 1,
  day: readiness.day,
  workedOutAt: new Date(readiness.workedOutAt),
  judgement: readiness.judgement,
  reasons: readiness.reasons,
  parts: readiness.parts,
})
