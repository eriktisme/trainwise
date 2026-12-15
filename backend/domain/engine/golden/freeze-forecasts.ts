/*
 * Freezes each Synthetic Athlete's season into inputs/forecasts.json for the
 * golden Forecasts. Run it only to change the frozen data on purpose, then
 * read the diff: `pnpm --filter backend exec tsx domain/engine/golden/freeze-forecasts.ts`.
 */
import { writeFileSync } from 'node:fs'

import { ROSTER } from '@/domain/simulation/roster'
import { simulateSeason } from '@/domain/simulation/season'
import { syntheticThresholds } from '@/domain/simulation/thresholds'

// The golden scenarios' first day, which the roster's Goal Events count from.
const FIRST_DAY = Date.parse('2027-01-04T00:00:00Z')
const DAY_MS = 86_400_000
// 36 weeks of history before 24 forecast weeks, more than the 252 days Fitness reads.
const WEEKS = 60
const FORECAST_WEEKS = 24
// How much of their plan each followed: time-crunched misses about 1 in 4 sessions.
const FOLLOWED = {
  'two-event': { due: 22, done: 21 },
  novice: { due: 16, done: 16 },
  'time-crunched': { due: 20, done: 15 },
  rising: { due: 16, done: 16 },
} as const

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

const frozen = Object.fromEntries(
  ROSTER.map((athlete, k) => {
    const goalEvents = athlete.goalEvents.map(({ inDays, ...event }, i) => ({
      id: `0193a5d0-0000-7000-8000-${String((k + 1) * 100 + i + 1).padStart(12, '0')}`,
      ...event,
      date: dayOf(FIRST_DAY + inDays * DAY_MS),
    }))
    const first = goalEvents[0]
    if (first === undefined)
      throw new Error(`${athlete.key} has no Goal Event.`)
    const endsOn = new Date(`${first.date}T00:00:00Z`)
    const { activities: season } = simulateSeason(athlete, {
      seed: 'golden-forecast',
      endsOn,
      weeks: WEEKS,
    })
    const monday = endsOn.getTime() - ((endsOn.getUTCDay() + 6) % 7) * DAY_MS
    const startsOn = dayOf(monday - (WEEKS - 1) * 7 * DAY_MS)
    const setOn = dayOf(monday - (FORECAST_WEEKS - 1) * 7 * DAY_MS)
    return [
      athlete.key,
      {
        seasonStartsOn: startsOn,
        thresholdsSetOn: setOn,
        goalEvents,
        availability: athlete.availability,
        planFollowed: FOLLOWED[athlete.key],
        weightKilograms: athlete.body.weightKilograms,
        thresholds: syntheticThresholds(athlete.body, endsOn).sports.map(
          ({ maxHeartRate: _max, setAt: _at, ...sport }) => ({
            ...sport,
            setOn,
          })
        ),
        activities: season.map((activity) => ({
          on: dayOf(activity.startedAt.getTime()),
          sport: activity.sport,
          durationSeconds: activity.durationSeconds,
          distanceMeters: activity.distanceMeters,
          trainingLoad: activity.trainingLoad,
          best20MinutePower: activity.best20MinutePower,
          paceByHeartRate: activity.paceByHeartRate,
        })),
      },
    ]
  })
)

writeFileSync(
  // From backend/, where the pnpm command above runs it.
  'domain/engine/golden/inputs/forecasts.json',
  `${JSON.stringify(frozen, null, 2)}\n`
)
