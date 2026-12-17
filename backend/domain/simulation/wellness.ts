import type { NewActivity } from '@/domain/contexts/training'
import type { ProviderWellnessDay } from '@/domain/contexts/wellness'

import { between, type Random } from './random'
import type { SyntheticAthlete } from './roster'

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60
// The same spans as Fitness and Fatigue, so a hard block reads here as it does on the phone.
const FITNESS_DAYS = 42
const FATIGUE_DAYS = 7
// The hour, on the clock the sessions are given in, by which the night is in, so a season ending earlier in the day leaves that morning out.
const WAKE_HOUR = 7
// Keeps a light trainer's small numbers from swinging the strain.
const LEAST_FITNESS = 15
// Below this share of the Threshold a session is easy, however long.
const HARD_INTENSITY = 0.85

/** What a morning recovers from: when each session started, how long it was and its Training Load. */
export type Session = Pick<
  NewActivity,
  'startedAt' | 'durationSeconds' | 'trainingLoad'
>

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

// Three draws, so values bunch near the middle as a body's do; its spread is about three standard deviations.
const noise = (random: Random, spread: number): number =>
  ((random() + random() + random()) / 1.5 - 1) * spread

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

// Training Load is hours times intensity squared times 100, so this undoes it.
const intensityOf = ({ durationSeconds, trainingLoad }: Session): number =>
  durationSeconds > 0
    ? Math.sqrt(trainingLoad / ((durationSeconds / 3600) * 100))
    : 0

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
 * Fitness raises resting heart rate and lowers HRV and sleep, a hard or long
 * session does so for the next morning, and an easier week lets them recover.
 * The same sessions, first day and source give the same mornings, so a later
 * `endsOn` only adds days. It tests coaching decisions, not physiology.
 */
export const simulateWellness = (
  athlete: SyntheticAthlete,
  sessions: readonly Session[],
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
  const days = Math.max(
    0,
    Math.floor((endsOn.getTime() - WAKE_HOUR * HOUR * 1000 - firstDay) / DAY) +
      1
  )
  const loads = Array.from({ length: days }, () => 0)
  const intensities = Array.from({ length: days }, () => 0)
  for (const session of sessions) {
    const day = Math.floor((session.startedAt.getTime() - firstDay) / DAY)
    if (day < 0 || day >= days) continue
    loads[day] = (loads[day] ?? 0) + session.trainingLoad
    intensities[day] = Math.max(intensities[day] ?? 0, intensityOf(session))
  }
  // Started at the first four weeks' averages, so the season does not open as if from nothing.
  const opening = loads.slice(0, 28)
  const trained = opening.filter((load) => load > 0)
  const average = (values: readonly number[]) =>
    values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
  let fitness = average(opening)
  let fatigue = fitness
  // Fatigue of the last week of mornings, so a block moves the morning and one session only through how hard it was.
  const lastWeek = Array.from({ length: 7 }, () => fatigue)
  let usualSession = average(trained)
  const illness = athlete.illFrom?.(weeks)
  // A few nights away with the watch left at home, drawn first so a longer season keeps it where it was.
  const tripFrom = 28 + Math.floor(random() * 42)
  const tripNights = 3 + Math.floor(random() * 3)
  const wellness: ProviderWellnessDay[] = []
  for (let day = 0; day < days; day++) {
    const yesterday = day === 0 ? 0 : (loads[day - 1] ?? 0)
    const usual = Math.max(fitness, LEAST_FITNESS)
    // Rest helps less than a hard block hurts, so two weeks off ill never read as fresh.
    const strain = clamp((average(lastWeek) - fitness) / usual, -0.2, 1.5)
    // Hard from its intensity, such as intervals, or from its size against their usual day, such as a long ride.
    const hardDay = Math.max(
      clamp(
        ((day === 0 ? 0 : (intensities[day - 1] ?? 0)) - HARD_INTENSITY) / 0.15,
        0,
        1
      ),
      clamp(1.5 * (yesterday / Math.max(usualSession, LEAST_FITNESS) - 1), 0, 1)
    )
    const ill = illness === undefined ? 0 : illnessOn(day - illness * 7)
    const weekday = day % 7
    // Saturday and Sunday mornings lie in; Monday's comes after a late Sunday.
    const lieIn = weekday >= 5 ? 0.6 : weekday === 0 ? -0.25 : 0
    const shortNight = random() < 0.06 ? between(random, 1.5, 3) : 0
    const worn = random() >= body.unwornNights
    // One shared part with opposite signs, so resting heart rate and HRV move against each other.
    const shared = noise(random, Math.SQRT1_2)
    const restingHeartRate =
      body.restingHeartRate +
      6 * strain +
      2.5 * hardDay +
      8 * ill +
      4.5 * (shared + noise(random, Math.SQRT1_2))
    const hrvShare =
      (1 - 0.3 * strain - 0.12 * hardDay - 0.35 * ill) *
      Math.exp(0.3 * (noise(random, Math.SQRT1_2) - shared))
    // Ill, they sleep a little longer, not less.
    const sleepHours =
      body.sleepHours +
      lieIn -
      0.4 * strain +
      0.5 * ill -
      shortNight +
      noise(random, 2.25)
    const away = day >= tripFrom && day < tripFrom + tripNights
    if (!away)
      wellness.push({
        day: dayOf(firstDay + day * DAY),
        measures: {
          'resting heart rate': Math.round(restingHeartRate),
          ...(worn && {
            'sleep duration': Math.round(clamp(sleepHours, 3, 11) * 60) * 60,
            ...(body.hrvRmssd !== null && {
              'hrv rmssd': Math.round(
                body.hrvRmssd * clamp(hrvShare, 0.3, 1.6)
              ),
            }),
          }),
        },
      })
    const load = loads[day] ?? 0
    fitness += (load - fitness) / FITNESS_DAYS
    fatigue += (load - fatigue) / FATIGUE_DAYS
    lastWeek[day % 7] = fatigue
    if (load > 0) usualSession += (load - usualSession) / FITNESS_DAYS
  }
  return wellness
}
