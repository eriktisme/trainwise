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
}: ReadinessPart): string => {
  const name = SHORT[part]
  if (value === null) return `${name} ${quality}`
  const range =
    usualRange === null
      ? `needs ${moreDays} more days`
      : `${position} ${shown(usualRange.low, part)}..${shown(usualRange.high, part)}`
  return `${name} ${shown(value, part)} ${range}${quality === 'earlier' ? ` from ${on}` : ''}`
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

/** What each morning of a Synthetic Athlete's season judges Readiness from. */
export const readinessInputsOf = ({
  wellness,
  loads,
}: FrozenSeason): ReadinessInput[] => {
  const readings: WellnessReading[] = wellness.flatMap(({ day, measures }) =>
    Object.entries(measures).map(([measure, value]) => ({
      day,
      measure: measure as WellnessMeasure,
      value,
      provider: 'synthetic',
      plausible: true,
    }))
  )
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

/** Each Synthetic Athlete's Readiness through their season, as text, for the golden file. */
export const renderReadinessSeasons = (): string =>
  readinessSeasons()
    .map(([key, season]) => [key, ...season.map(renderDay)].join('\n'))
    .join('\n\n') + '\n'
