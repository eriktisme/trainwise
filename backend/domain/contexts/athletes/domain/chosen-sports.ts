export const CHOSEN_SPORTS = ['running', 'cycling', 'strength'] as const

export type ChosenSport = (typeof CHOSEN_SPORTS)[number]

export type ChosenSportsRefusal = 'no endurance sport' | 'sport listed twice'

/** Strength is planned around runs and rides, so a choice needs at least one of them. */
export const whyRefused = (
  sports: readonly ChosenSport[]
): ChosenSportsRefusal | undefined => {
  if (new Set(sports).size !== sports.length) return 'sport listed twice'
  if (!sports.includes('running') && !sports.includes('cycling'))
    return 'no endurance sport'
  return undefined
}

// In one order, so the same choice is stored the same way however the phone listed it.
export const inSportOrder = (
  sports: readonly ChosenSport[]
): ChosenSport[] => CHOSEN_SPORTS.filter((sport) => sports.includes(sport))
