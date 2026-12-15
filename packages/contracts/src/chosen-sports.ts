import { z } from 'zod'

/** A Sport the Athlete may choose to train: mobility is left out, since the Training Engine plans none. */
export const ChosenSport = z.enum(['running', 'cycling', 'strength'])

export type ChosenSport = z.infer<typeof ChosenSport>

/** What the Athlete's strength sessions train, as `GLOSSARY.md` defines Strength Focus. */
export const StrengthFocus = z.enum(['lower body', 'full body'])

export type StrengthFocus = z.infer<typeof StrengthFocus>

/** The Sports the Athlete chose to train, as `GLOSSARY.md` defines Chosen Sports, with their Strength Focus. */
export const ChosenSports = z.object({
  sports: z.array(ChosenSport).max(3),
  // Optional, since an API before it sends none; the phone reads none as lower body.
  strengthFocus: StrengthFocus.optional(),
})

export type ChosenSports = z.infer<typeof ChosenSports>

/** The payload of the command that replaces the Athlete's Chosen Sports as a whole; with no Strength Focus, as an app before it sends, the focus stays as it was. */
export const ChooseSports = ChosenSports

export type ChooseSports = z.infer<typeof ChooseSports>

/** Why the API refused a choice of Sports. */
export const ChosenSportsRefusal = z.enum([
  'no endurance sport',
  'sport listed twice',
])

export type ChosenSportsRefusal = z.infer<typeof ChosenSportsRefusal>
