import type { ProviderWellnessDay } from '@/domain/contexts/wellness'
import type { NewActivity } from '@/domain/contexts/training'

import { between, type Random } from './random'
import type { SyntheticAthlete } from './roster'

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60
// The same spans as Fitness and Fatigue, so a hard block reads here as it does on the phone.
const FITNESS_DAYS = 42
const FATIGUE_DAYS = 7
// The hour, in UTC, by which the night is in, so a season ending earlier in the day leaves that morning out.
const WAKE_HOUR = 7
// Keeps a light trainer's small numbers from swinging the strain.
const LEAST_FITNESS = 15

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

// Three draws, so values bunch near the middle as a body's do.
const noise = (random: Random, spread: number): number =>
  ((random() + random() + random()) / 1.5 - 1) * spread

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/*
 * How ill they are on a day, from 0 to 1, counted from the first Monday off:
 * it builds over the three days before, holds for five, and fades over the
 * fortnight after.
 */
const illnessOn = (daysIn: number): number =>
  daysIn < -3
    ? 0
    : daysIn < 0
      ? (daysIn + 4) / 4
      : daysIn <= 4
        ? 1
        : Math.max(0, 1 - (daysIn - 4) / 13)

/**
 * Each morning's sleep, resting heart rate and HRV from `firstDay` until
 * `endsOn`, moved by the training before it: a block harder than their
 * Fitness raises resting heart rate and lowers HRV and sleep, a hard day
 * does so for the next morning, and an easier week lets them recover. It
 * tests coaching decisions, not physiology.
 */
export const simulateWellness = (
  athlete: SyntheticAthlete,
  activities: readonly NewActivity[],
  {
    firstDay,
    endsOn,
    weeks,
    random,
  }: {
    readonly firstDay: number
    readonly endsOn: Date
    readonly weeks: number
    readonly random: Random
  }
): ProviderWellnessDay[] => {
  const { body } = athlete
  const days =
    Math.floor((endsOn.getTime() - WAKE_HOUR * HOUR * 1000 - firstDay) / DAY) +
    1
  const loads = Array.from({ length: Math.max(0, days) }, () => 0)
  for (const { startedAt, trainingLoad } of activities) {
    const day = Math.floor((startedAt.getTime() - firstDay) / DAY)
    if (day >= 0 && day < loads.length)
      loads[day] = (loads[day] ?? 0) + trainingLoad
  }
  // Started at the first four weeks' average, so the season does not open as if from nothing.
  const opening = loads.slice(0, 28)
  let fitness =
    opening.reduce((sum, load) => sum + load, 0) / Math.max(1, opening.length)
  let fatigue = fitness
  const illness = athlete.illFrom?.(weeks)
  const wellness: ProviderWellnessDay[] = []
  for (let day = 0; day < loads.length; day++) {
    const yesterday = day === 0 ? fitness : (loads[day - 1] ?? 0)
    const usual = Math.max(fitness, LEAST_FITNESS)
    // Rest helps less than a hard block hurts, so two weeks off ill never read as fresh.
    const strain = clamp((fatigue - fitness) / usual, -0.2, 1.5)
    const hardDay = clamp(yesterday / usual - 1, 0, 2)
    const ill = illness === undefined ? 0 : illnessOn(day - illness * 7)
    const weekday = day % 7
    // Saturday and Sunday mornings lie in; Monday's comes after a late Sunday.
    const lieIn = weekday >= 5 ? 0.6 : weekday === 0 ? -0.25 : 0
    const shortNight = random() < 0.06 ? between(random, 1.5, 3) : 0
    const worn = random() >= body.unwornNights
    const restingHeartRate =
      body.restingHeartRate +
      6 * strain +
      1.5 * hardDay +
      8 * ill +
      noise(random, 1.5)
    const hrvShare =
      1 - 0.3 * strain - 0.08 * hardDay - 0.35 * ill + noise(random, 0.08)
    const sleepHours =
      body.sleepHours +
      lieIn -
      0.4 * strain -
      0.5 * ill -
      shortNight +
      noise(random, 0.5)
    wellness.push({
      day: dayOf(firstDay + day * DAY),
      measures: {
        'resting heart rate': Math.round(restingHeartRate),
        ...(worn && {
          'sleep duration': Math.round(clamp(sleepHours, 3, 11) * 60) * 60,
          ...(body.hrvRmssd !== null && {
            'hrv rmssd': Math.round(body.hrvRmssd * clamp(hrvShare, 0.4, 1.4)),
          }),
        }),
      },
    })
    const load = loads[day] ?? 0
    fitness += (load - fitness) / FITNESS_DAYS
    fatigue += (load - fatigue) / FATIGUE_DAYS
  }
  return wellness
}
