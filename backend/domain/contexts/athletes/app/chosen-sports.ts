import {
  type ChosenSport,
  type ChosenSportsRefusal,
  inSportOrder,
  whyRefused,
} from '../domain/chosen-sports'
import { accepted, type Outcome, refused } from './outcome'
import type { AthletesChosenSports } from './ports'

export const chooseSports = async (
  chosenSports: AthletesChosenSports,
  wanted: readonly ChosenSport[]
): Promise<Outcome<ChosenSportsRefusal>> => {
  const refusal = whyRefused(wanted)
  if (refusal !== undefined) return refused(refusal)
  const sports = inSportOrder(wanted)
  const current = await chosenSports.read()
  if (current === undefined || current.join() !== sports.join())
    await chosenSports.set(sports)
  return accepted
}
