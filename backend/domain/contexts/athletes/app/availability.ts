import {
  type Availability,
  type AvailabilityRefusal,
  inWeekOrder,
  sameAvailability,
  whyRefused,
} from '../domain/availability'
import { accepted, type Outcome, refused } from './outcome'
import type { AthletesAvailability } from './ports'

export const setAvailability = async (
  availability: AthletesAvailability,
  wanted: Availability
): Promise<Outcome<AvailabilityRefusal>> => {
  const refusal = whyRefused(wanted)
  if (refusal !== undefined) return refused(refusal)
  const current = await availability.read()
  if (current === undefined || !sameAvailability(current, wanted))
    await availability.set(inWeekOrder(wanted))
  return accepted
}
