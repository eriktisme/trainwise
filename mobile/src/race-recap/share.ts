import {
  clockFor,
  formatDate,
  formatDistance,
  formatRaceRange,
  formatRaceTime,
} from '@/format/format'
import type { GoalEventRow } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'

import { formatResult } from './recap'
import type { RaceRow } from './rows'

/**
 * Everything a shared race image may show, and nothing else: a race result
 * only, never a health value, Wellness, Training Load, weekly volume or
 * anything from before the race but the Forecast it was raced against. The
 * image is drawn from this alone, so nothing else can reach it.
 */
export interface ShareCardFields {
  /** "13 December 2026". */
  readonly date: string
  readonly name: string
  /** "21.1 km". */
  readonly distance: string
  /** "1:43:12". */
  readonly time: string
  /** The Forecast's range on the day in words, "1 h 41 to 1 h 45", or undefined with none. */
  readonly forecast: string | undefined
  /** The minimum Target in words, "1 h 45", or undefined for finishing. */
  readonly target: string | undefined
  /** Where each sits on one axis, faster to the left, from 0 to 1. */
  readonly bar: {
    readonly result: number
    readonly band: { readonly from: number; readonly to: number } | undefined
    readonly target: number | undefined
  }
  /** The image in words, for VoiceOver and as the shared text. */
  readonly label: string
}

/** The fields of a shared race image, from the race and only the parts of its Goal Event a result needs. */
export const shareCardOf = (
  race: Pick<RaceRow, 'resultSeconds' | 'forecast'>,
  event: Pick<
    GoalEventRow,
    'name' | 'date' | 'distanceMeters' | 'minimumTargetSeconds'
  >
): ShareCardFields => {
  const { resultSeconds, forecast } = race
  const target = event.minimumTargetSeconds
  const values = [
    resultSeconds,
    ...(forecast === null
      ? []
      : [forecast.fastestSeconds, forecast.slowestSeconds]),
    ...(target === null ? [] : [target]),
  ]
  const clock = clockFor(values)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const margin = Math.max((high - low) / 6, resultSeconds / 100)
  const at = (seconds: number) =>
    (seconds - low + margin) / (high - low + 2 * margin)
  const forecastWords =
    forecast === null
      ? undefined
      : formatRaceRange(forecast.fastestSeconds, forecast.slowestSeconds, clock)
  const targetWords =
    target === null ? undefined : formatRaceTime(target, clock)
  const date = formatDate(dateOf(event.date))
  const distance = formatDistance(event.distanceMeters)
  const time = formatResult(resultSeconds)
  return {
    date,
    name: event.name,
    distance,
    time,
    forecast: forecastWords,
    target: targetWords,
    bar: {
      result: at(resultSeconds),
      band:
        forecast === null
          ? undefined
          : {
              from: at(forecast.fastestSeconds),
              to: at(forecast.slowestSeconds),
            },
      target: target === null ? undefined : at(target),
    },
    label: [
      `${event.name}, ${distance}, ${date}: ${time}.`,
      forecastWords === undefined ? undefined : `Forecast ${forecastWords}.`,
      targetWords === undefined ? undefined : `Target ${targetWords}.`,
      'trainwise.dev',
    ]
      .filter((part): part is string => part !== undefined)
      .join(' '),
  }
}
