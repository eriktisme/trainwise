import {
  ended,
  type Interruption,
  type InterruptionChange,
  type InterruptionEnd,
  type InterruptionRefusal,
  type InterruptionToAdd,
  sameInterruption,
  stillPossibleOf,
  whyRefused,
  withoutDay,
} from '../domain/interruption'
import { accepted, type Outcome, refused } from './outcome'
import type { AthletesInterruptions } from './ports'

type Answer = Outcome<InterruptionRefusal>

// A repeat finds its ID already there and adds nothing, even after a later change.
export const addInterruption = async (
  interruptions: AthletesInterruptions,
  interruption: InterruptionToAdd
): Promise<Answer> => {
  const stored: Interruption = {
    ...interruption,
    stillPossible: stillPossibleOf(interruption.stillPossible),
  }
  const refusal = whyRefused(stored)
  if (refusal !== undefined) return refused(refusal)
  const added = await interruptions.add(stored)
  return added === 'taken' ? refused('already exists') : accepted
}

export const changeInterruption = async (
  interruptions: AthletesInterruptions,
  change: InterruptionChange
): Promise<Answer> => {
  const current = await interruptions.find(change.id)
  if (current === undefined) return refused('not found')
  const changed = {
    ...change,
    easeBack: change.easeBack ?? current.easeBack,
    stillPossible:
      change.stillPossible === undefined
        ? current.stillPossible
        : stillPossibleOf(change.stillPossible),
  }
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

/**
 * Takes an Interruption away for good, such as one added by mistake. The
 * Update sends every Interruption whole, so a phone drops it without a
 * tombstone, and the health data goes with the row.
 */
export const removeInterruption = async (
  interruptions: AthletesInterruptions,
  { id }: { readonly id: string }
): Promise<Answer> => {
  const current = await interruptions.find(id)
  if (current === undefined) return refused('not found')
  await interruptions.remove(id)
  return accepted
}

/**
 * Takes a day out of an Interruption, as accepting a Proposal to train on it
 * does, shortening or splitting it as `withoutDay` does. One since removed,
 * or that no longer covers the day, has nothing to take out.
 */
export const takeDayOut = async (
  interruptions: AthletesInterruptions,
  { id, day, splitId }: { id: string; day: string; splitId: string }
): Promise<void> => {
  const current = await interruptions.find(id)
  if (current === undefined) return
  const [first, second] = withoutDay(current, day, splitId)
  if (first === undefined) {
    await interruptions.remove(id)
    return
  }
  if (!sameInterruption(current, first)) await interruptions.replace(first)
  if (second !== undefined) await interruptions.add(second)
}
