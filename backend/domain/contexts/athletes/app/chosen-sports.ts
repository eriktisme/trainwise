import {
  type ChosenSport,
  type ChosenSportsRefusal,
  DEFAULT_STRENGTH_FOCUS,
  inSportOrder,
  type StrengthFocus,
  whyRefused,
} from '../domain/chosen-sports'
import { accepted, type Outcome, refused } from './outcome'
import type { AthletesChosenSports } from './ports'

/** With no Strength Focus, as an app before it sends, the focus stays as it was. */
export const chooseSports = async (
  chosenSports: AthletesChosenSports,
  wanted: readonly ChosenSport[],
  focus?: StrengthFocus
): Promise<Outcome<ChosenSportsRefusal>> => {
  const refusal = whyRefused(wanted)
  if (refusal !== undefined) return refused(refusal)
  const sports = inSportOrder(wanted)
  const current = await chosenSports.read()
  const strengthFocus =
    focus ?? current?.strengthFocus ?? DEFAULT_STRENGTH_FOCUS
  if (
    current === undefined ||
    current.sports.join() !== sports.join() ||
    current.strengthFocus !== strengthFocus
  )
    await chosenSports.set({ sports, strengthFocus })
  return accepted
}
