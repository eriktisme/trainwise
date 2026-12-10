import { checkInFor, judgeReadiness } from '@/domain/engine'

import {
  FROZEN_SEASONS,
  type FrozenSeason,
  readinessInputsOf,
} from './readiness'

/*
 * The mornings each Synthetic Athlete would be asked a Check-in, from the
 * same frozen season as their Readiness, with the sessions they did as that
 * day's Workouts, so a change in how often it asks shows in review.
 */

const renderSeason = (season: FrozenSeason): string[] => {
  const inputs = readinessInputsOf(season)
  const workoutDays = inputs.filter(({ today }) =>
    season.workouts.some(
      ({ day, kind }) => day === today && (kind === 'hard' || kind === 'long')
    )
  ).length
  const asked = inputs.flatMap((readiness) => {
    const workouts = season.workouts.filter(
      ({ day }) => day === readiness.today
    )
    const checkIn = checkInFor({
      readiness,
      workouts,
      interruptions: [],
      painReports: [],
    })
    if (checkIn === null) return []
    return [
      [
        `  ${readiness.today} ${judgeReadiness(readiness).judgement}`,
        workouts.map(({ kind }) => kind).join(' '),
        checkIn.doubts.map(({ part, why }) => `${part} ${why}`).join(', '),
        `asks ${checkIn.questions.join(', ')}`,
      ].join(' | '),
    ]
  })
  return [
    `  asked on ${asked.length} of ${inputs.length} mornings, ${workoutDays} with a hard or long Workout`,
    ...asked,
  ]
}

/** The days each Synthetic Athlete would be asked a Check-in, as text, for the golden file. */
export const renderCheckInSeasons = (): string =>
  Object.entries(FROZEN_SEASONS)
    .map(([key, season]) => [key, ...renderSeason(season)].join('\n'))
    .join('\n\n') + '\n'
