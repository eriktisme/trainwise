import type {
  ChosenSport,
  ChosenSportsRefusal,
  GoalEventSport,
  Sport,
} from '@repo/contracts'

/** Every Sport the Athlete may choose, in the order the API stores them. */
export const CHOSEN_SPORTS: readonly ChosenSport[] = [
  'running',
  'cycling',
  'strength',
  'mobility',
]

export const ENDURANCE: readonly ChosenSport[] = ['running', 'cycling']

/** The API's own rule, in the athletes context's README, so a refused choice never shows. */
export const whyRefused = (
  sports: readonly ChosenSport[]
): ChosenSportsRefusal | undefined => {
  if (new Set(sports).size !== sports.length) return 'sport listed twice'
  if (!sports.includes('running') && !sports.includes('cycling'))
    return 'no endurance sport'
  return undefined
}

export const REFUSAL_WORDS: Readonly<Record<ChosenSportsRefusal, string>> = {
  'no endurance sport': 'Choose Run, Ride or both.',
  'sport listed twice': 'A sport is listed twice.',
}

export const inSportOrder = (sports: readonly ChosenSport[]): ChosenSport[] =>
  CHOSEN_SPORTS.filter((sport) => sports.includes(sport))

export const toggled = (
  sports: readonly ChosenSport[],
  sport: ChosenSport
): ChosenSport[] =>
  inSportOrder(
    sports.includes(sport)
      ? sports.filter((each) => each !== sport)
      : [...sports, sport]
  )

const DAY = 24 * 60 * 60 * 1000

// Twelve weeks, so an Athlete back from a short break still finds their Sports ticked.
const LATELY_DAYS = 84

// One holiday ride is not a Sport the Athlete trains.
const FEWEST_ACTIVITIES = 2

export interface WhatWasTrained {
  readonly activities: readonly {
    readonly sport: Sport
    readonly startedAt: Date
  }[]
  /** Each Goal Event's Sport and day, YYYY-MM-DD. */
  readonly goalEvents: readonly {
    readonly sport: GoalEventSport
    readonly date: string
  }[]
  readonly now: Date
}

/**
 * What setup ticks before the Athlete says: each Sport they trained at least
 * twice in the last twelve weeks, and each with a Goal Event still ahead.
 * Mobility is never ticked for them, as it is planned only once chosen.
 */
export const prefilled = ({
  activities,
  goalEvents,
  now,
}: WhatWasTrained): ChosenSport[] => {
  const since = now.getTime() - LATELY_DAYS * DAY
  // Compared as text against the Athlete's own today, as Goal Event days are.
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)
  return CHOSEN_SPORTS.filter(
    (sport) =>
      (sport !== 'mobility' &&
        activities.filter(
          (each) =>
            each.sport === sport &&
            each.startedAt.getTime() >= since &&
            each.startedAt.getTime() <= now.getTime()
        ).length >= FEWEST_ACTIVITIES) ||
      goalEvents.some((each) => each.sport === sport && each.date >= today)
  )
}
