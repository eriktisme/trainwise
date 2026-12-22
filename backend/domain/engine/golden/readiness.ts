import {
  formBetween,
  judgeReadiness,
  type Readiness,
  type ReadinessInput,
  type ReadinessPart,
  type WellnessMeasure,
  type WellnessReading,
} from '@/domain/engine'

import { dayNumber, dayOf } from '../days'
import frozen from './inputs/readiness.json'

/*
 * Each Synthetic Athlete's Readiness on every morning of their season, from
 * their own simulated Wellness and Training Load, frozen as data by
 * freeze-readiness.ts, so a change to the simulator never changes the file;
 * only a rule change does.
 */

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
  provider,
  disagreement,
}: ReadinessPart): string => {
  const name = SHORT[part]
  if (value === null) return `${name} ${quality}`
  const range =
    usualRange === null
      ? `needs ${moreDays} more days`
      : `${position} ${shown(usualRange.low, part)}..${shown(usualRange.high, part)}`
  // Only the two-source season names its Providers, so the single-source seasons read as before.
  const source =
    provider === null || provider === 'synthetic' ? '' : ` [${provider}]`
  const disagrees =
    disagreement === undefined
      ? ''
      : ` disagrees ${disagreement.provider} ${shown(disagreement.value, part)}`
  return `${name} ${shown(value, part)} ${range}${quality === 'earlier' ? ` from ${on}` : ''}${source}${disagrees}`
}

const renderDay = (readiness: Readiness): string =>
  [
    `  ${readiness.day} ${readiness.judgement ?? 'not judged'}`,
    readiness.parts.map(renderPart).join(', '),
    readiness.reasons
      .map(({ code, params }) =>
        params.part === undefined ? code : `${code}(${params.part})`
      )
      .join(' '),
  ]
    .filter((text) => text !== '')
    .join(' | ')

export interface FrozenSeason {
  readonly wellness: readonly {
    readonly day: string
    readonly measures: Partial<Record<WellnessMeasure, number>>
  }[]
  readonly loads: readonly { day: string; trainingLoad: number }[]
  /** Each simulated session's day and the kind of Workout it stands for. */
  readonly workouts: readonly {
    readonly day: string
    readonly kind: 'easy' | 'long' | 'hard' | 'strength'
  }[]
}

export const FROZEN_SEASONS = frozen as Readonly<Record<string, FrozenSeason>>

const syntheticReadings = (
  wellness: FrozenSeason['wellness']
): WellnessReading[] =>
  wellness.flatMap(({ day, measures }) =>
    Object.entries(measures).map(([measure, value]) => ({
      day,
      measure: measure as WellnessMeasure,
      value,
      provider: 'synthetic',
      plausible: true,
    }))
  )

/*
 * The two-event Athlete wearing a Garmin that reaches Intervals.icu and an
 * Apple Watch that writes to Apple Health: the phone reads a steady 50
 * minutes less sleep, 4 beats more and HRV as SDNN, every eleventh night 90
 * minutes less, and Intervals.icu misses every seventh day and ten days in
 * the middle, so its mornings show each source judged against its own range.
 */
const twoSourceReadings = (
  wellness: FrozenSeason['wellness']
): WellnessReading[] =>
  wellness.flatMap(({ day, measures }, i) => {
    const intervals =
      i % 7 === 3 || (i >= 80 && i < 90)
        ? []
        : Object.entries(measures).map(([measure, value]) => ({
            day,
            measure: measure as WellnessMeasure,
            value,
            provider: 'intervals.icu',
            plausible: true,
          }))
    const sleep = measures['sleep duration']
    const rhr = measures['resting heart rate']
    const hrv = measures['hrv rmssd']
    const phone = (measure: WellnessMeasure, value: number) => ({
      day,
      measure,
      value,
      provider: 'apple health',
      plausible: true,
    })
    return [
      ...intervals,
      ...(sleep === undefined
        ? []
        : [phone('sleep duration', sleep - (i % 11 === 0 ? 90 : 50) * 60)]),
      ...(rhr === undefined ? [] : [phone('resting heart rate', rhr + 4)]),
      ...(hrv === undefined ? [] : [phone('hrv sdnn', Math.round(hrv * 1.3))]),
    ]
  })

/** What each morning of a Synthetic Athlete's season judges Readiness from. */
export const readinessInputsOf = (
  { wellness, loads }: FrozenSeason,
  readingsOf: (
    wellness: FrozenSeason['wellness']
  ) => WellnessReading[] = syntheticReadings
): ReadinessInput[] => {
  const readings = readingsOf(wellness)
  const first = dayNumber(wellness[0]?.day ?? '2027-01-04')
  const last = dayNumber(wellness.at(-1)?.day ?? '2027-01-04')
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const today = first + i
    return {
      today: dayOf(today),
      wellness: readings.filter(({ day }) => {
        const n = dayNumber(day)
        return n <= today && n >= today - 42
      }),
      form: formBetween(loads, dayOf(today - 43), dayOf(today - 1)),
    }
  })
}

/** Each Synthetic Athlete's Readiness on every morning of their season, as their own wellness and Training Load set it, by their key. */
export const readinessSeasons = (): readonly (readonly [
  string,
  Readiness[],
])[] =>
  Object.entries(FROZEN_SEASONS).map(
    ([key, season]) =>
      [
        key,
        readinessInputsOf(season).map((input) => judgeReadiness(input)),
      ] as const
  )

/**
 * Each Synthetic Athlete's Readiness through their season, as text, for the
 * golden file. A reviewer should see most mornings ready; `two-event` go
 * easier, then easy only with `rest-if-unwell`, around its two weeks off ill;
 * and `novice` judged without HRV, which its device never records.
 */
export const renderReadinessSeasons = (): string => {
  const twoEvent = FROZEN_SEASONS['two-event']
  const twoSources =
    twoEvent === undefined
      ? []
      : [
          [
            'two-sources',
            readinessInputsOf(twoEvent, twoSourceReadings).map((input) =>
              judgeReadiness(input)
            ),
          ] as const,
        ]
  return (
    [...readinessSeasons(), ...twoSources]
      .map(([key, season]) => [key, ...season.map(renderDay)].join('\n'))
      .join('\n\n') + '\n'
  )
}
