import {
  ended,
  type Interruption,
  type InterruptionEnd,
  type InterruptionRefusal,
  sameInterruption,
  whyRefused,
} from '../domain/interruption'
import { accepted, type Outcome, refused } from './outcome'
import type { AthletesInterruptions } from './ports'

type Answer = Outcome<InterruptionRefusal>

// A repeat finds its ID already there and adds nothing, even after a later change.
export const addInterruption = async (
  interruptions: AthletesInterruptions,
  interruption: Interruption
): Promise<Answer> => {
  const refusal = whyRefused(interruption)
  if (refusal !== undefined) return refused(refusal)
  const added = await interruptions.add(interruption)
  return added === 'taken' ? refused('already exists') : accepted
}

export const changeInterruption = async (
  interruptions: AthletesInterruptions,
  changed: Interruption
): Promise<Answer> => {
  const current = await interruptions.find(changed.id)
  if (current === undefined) return refused('not found')
  const refusal = whyRefused(changed)
  if (refusal !== undefined) return refused(refusal)
  if (!sameInterruption(current, changed)) await interruptions.replace(changed)
  return accepted
}

export const endInterruption = async (
  interruptions: AthletesInterruptions,
  { id, endsOn }: InterruptionEnd
): Promise<Answer> => {
  const current = await interruptions.find(id)
  if (current === undefined) return refused('not found')
  const next = ended(current, endsOn)
  if (typeof next === 'string') return refused(next)
  if (!sameInterruption(current, next)) await interruptions.replace(next)
  return accepted
}
