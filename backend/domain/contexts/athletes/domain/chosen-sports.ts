export const CHOSEN_SPORTS = [
  'running',
  'cycling',
  'strength',
  'mobility',
] as const

export type ChosenSport = (typeof CHOSEN_SPORTS)[number]

/** What the Athlete's strength sessions train; lower body until they choose. */
export type StrengthFocus = 'lower body' | 'full body'

export const DEFAULT_STRENGTH_FOCUS: StrengthFocus = 'lower body'

/** The Chosen Sports as they are kept, with the Strength Focus beside them. */
export interface SportsChoice {
  readonly sports: readonly ChosenSport[]
  readonly strengthFocus: StrengthFocus
}

export type ChosenSportsRefusal = 'no endurance sport' | 'sport listed twice'

/** Strength and mobility are planned around runs and rides, so a choice needs at least one of them. */
export const whyRefused = (
  sports: readonly ChosenSport[]
): ChosenSportsRefusal | undefined => {
  if (new Set(sports).size !== sports.length) return 'sport listed twice'
  if (!sports.includes('running') && !sports.includes('cycling'))
    return 'no endurance sport'
  return undefined
}

// In one order, so the same choice is stored the same way however the phone listed it.
export const inSportOrder = (sports: readonly ChosenSport[]): ChosenSport[] =>
  CHOSEN_SPORTS.filter((sport) => sports.includes(sport))
