import {
  CONDITION_DAYS,
  formBetween,
  judgeReadiness,
  type Readiness,
  type ReadinessPart,
  type WellnessMeasure,
  type WellnessReading,
} from '@/domain/engine'

import { dayNumber, dayOf } from '../days'

/*
 * Made-up bodies through 14 Weeks, so each rule of Readiness shows in one
 * file. Every value comes from a fixed formula, never randomness, so the file
 * changes only when a rule does. They stand in until the Synthetic Athletes
 * have Wellness of their own (#169).
 */

const FIRST = dayNumber('2027-01-04')
const DAYS = 98

// A fixed, uneven wobble between -1 and 1 from an integer hash, so usual days are never alike and each measure wobbles on its own.
const wobble = (day: number, salt: number) => {
  let hash = Math.imul(day + 1000, 2_654_435_761) ^ Math.imul(salt, 40_503)
  hash = Math.imul(hash ^ (hash >>> 15), 2_246_822_519)
  hash ^= hash >>> 13
  return ((hash >>> 0) % 2001) / 1000 - 1
}

// The same Week of Training Load each Week, a third more in Weeks 7 and 8.
const WEEK_LOAD = [60, 0, 90, 45, 0, 130, 55]
const hardBlock = (day: number) => day >= 42 && day < 56
const loadOn = (day: number, heavy: boolean) =>
  (WEEK_LOAD[((day % 7) + 7) % 7] ?? 0) * (heavy && hardBlock(day) ? 1.35 : 1)

interface Body {
  readonly measures: readonly WellnessMeasure[]
  /** The first day the device records anything. */
  readonly from: number
  /** Whether Weeks 7 and 8 are a heavy block the body answers. */
  readonly heavy: boolean
  /** Days of an illness the body shows before and during, if any. */
  readonly ill: readonly [number, number] | null
  /** Days with no sleep recorded. */
  readonly noSleepOn: (day: number) => boolean
}

const BODIES: Readonly<Record<string, Body>> = {
  // Steady training and steady recovery.
  rested: {
    measures: ['sleep duration', 'resting heart rate', 'hrv rmssd'],
    from: 0,
    heavy: false,
    ill: null,
    noSleepOn: () => false,
  },
  // A heavy block in Weeks 7 and 8 that HRV, resting heart rate and Form answer, then a recovery.
  'hard-block': {
    measures: ['sleep duration', 'resting heart rate', 'hrv rmssd'],
    from: 0,
    heavy: true,
    ill: null,
    noSleepOn: () => false,
  },
  // Unwell for a week from day 70, the resting heart rate rising and HRV falling for days.
  illness: {
    measures: ['sleep duration', 'resting heart rate', 'hrv rmssd'],
    from: 0,
    heavy: false,
    ill: [70, 77],
    noSleepOn: () => false,
  },
  // A device that records no HRV.
  'no-hrv': {
    measures: ['sleep duration', 'resting heart rate'],
    from: 0,
    heavy: true,
    ill: null,
    noSleepOn: () => false,
  },
  // A device first worn on day 60, and some nights with no sleep recorded.
  'new-device': {
    measures: ['sleep duration', 'resting heart rate', 'hrv rmssd'],
    from: 60,
    heavy: false,
    ill: null,
    noSleepOn: (day) => day % 9 === 4,
  },
}

const valueOf = (body: Body, measure: WellnessMeasure, day: number): number => {
  const strain = body.heavy && hardBlock(day) ? (day - 42) / 14 : 0
  const unwell =
    body.ill !== null && day >= body.ill[0] - 2 && day <= body.ill[1] ? 1 : 0
  switch (measure) {
    case 'sleep duration':
      return Math.round(7.25 * 3600 + 1500 * wobble(day, 1) - 2400 * unwell)
    case 'resting heart rate':
      return Math.round(50 + 1.5 * wobble(day, 2) + 4 * strain + 8 * unwell)
    case 'hrv rmssd':
    case 'hrv sdnn':
      return Math.round(64 + 5 * wobble(day, 3) - 14 * strain - 20 * unwell)
  }
}

const readinessOf = (body: Body, day: number): Readiness => {
  const wellness: WellnessReading[] = []
  for (let n = Math.max(body.from, day - 42); n <= day; n += 1)
    for (const measure of body.measures)
      if (
        n >= body.from &&
        !(measure === 'sleep duration' && body.noSleepOn(n))
      )
        wellness.push({
          day: dayOf(FIRST + n),
          measure,
          value: valueOf(body, measure, n),
          provider: 'intervals.icu',
          plausible: true,
        })
  // Training began long before the season shown, so Form has settled.
  const loads = Array.from({ length: day + CONDITION_DAYS }, (_, i) => ({
    day: dayOf(FIRST - CONDITION_DAYS + i),
    trainingLoad: loadOn(i - CONDITION_DAYS, body.heavy),
  }))
  return judgeReadiness({
    today: dayOf(FIRST + day),
    wellness,
    form: formBetween(loads, dayOf(FIRST + day - 43), dayOf(FIRST + day - 1)),
  })
}

const SHORT: Readonly<Record<string, string>> = {
  sleep: 'sleep',
  'resting-heart-rate': 'rhr',
  hrv: 'hrv',
  form: 'form',
}

const shown = (value: number, part: string) =>
  part === 'sleep' ? `${(value / 3600).toFixed(1)}h` : `${value}`

const renderPart = ({
  part,
  value,
  usualRange,
  position,
  quality,
  on,
  moreDays,
}: ReadinessPart): string => {
  const name = SHORT[part]
  if (value === null) return `${name} ${quality}`
  const range =
    usualRange === null
      ? `needs ${moreDays} more days`
      : `${position} ${shown(usualRange.low, part)}..${shown(usualRange.high, part)}`
  return `${name} ${shown(value, part)} ${range}${quality === 'earlier' ? ` from ${on}` : ''}`
}

/** Each made-up body's Readiness on every day of its 14 Weeks, as text, for the golden file. */
export const renderReadinessSeasons = (): string =>
  Object.entries(BODIES)
    .map(([key, body]) =>
      [
        key,
        ...Array.from({ length: DAYS }, (_, day) => {
          const readiness = readinessOf(body, day)
          const reasons = readiness.reasons.map(({ code, params }) =>
            params.part === undefined ? code : `${code}(${params.part})`
          )
          return [
            `  ${readiness.day} ${readiness.judgement ?? 'not judged'}`,
            readiness.parts.map(renderPart).join(', '),
            reasons.join(' '),
          ]
            .filter((text) => text !== '')
            .join(' | ')
        }),
      ].join('\n')
    )
    .join('\n\n') + '\n'
