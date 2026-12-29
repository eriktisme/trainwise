import { strictness } from '@repo/contracts'

import { addDays } from '@/domain/engine'

export const INTERRUPTION_TYPES = [
  'holiday',
  'travel',
  // Work, family or the rest of life: like a holiday, it has dates and no Restriction.
  'busy',
  // Gear out of use, such as a bike in for repair: dates, no Restriction, and usually Sports Still Possible.
  'gear',
  'illness',
  'injury',
  'surgery',
] as const

export type InterruptionType = (typeof INTERRUPTION_TYPES)[number]

export const MEDICAL_TYPES = ['illness', 'injury', 'surgery'] as const

// A closed list, so the Training Engine can honour each one; no free text, since this is health data.
export const RESTRICTIONS = [
  'no-training',
  'no-running',
  'easy-only',
  'easy-cycling-only',
] as const

export type Restriction = (typeof RESTRICTIONS)[number]

/** The Sports time off that is not medical may still allow, as `GLOSSARY.md` names Sports Still Possible. */
export const STILL_POSSIBLE_SPORTS = ['running', 'cycling'] as const

export type StillPossibleSport = (typeof STILL_POSSIBLE_SPORTS)[number]

// Days are calendar dates, YYYY-MM-DD, in the Athlete's own time zone, so they compare as text.
export interface Interruption {
  readonly id: string
  readonly type: InterruptionType
  readonly startsOn: string
  /** Null while it runs until cleared. */
  readonly endsOn: string | null
  readonly restriction: Restriction | null
  /** A busy period only: whether training eases back in once it ends. */
  readonly easeBack: boolean
  /** Not medical only: the Sports Still Possible on its days, in the order of STILL_POSSIBLE_SPORTS; empty plans nothing. */
  readonly stillPossible: readonly StillPossibleSport[]
}

/** A change as the phone sends it: one that leaves out easeBack or stillPossible keeps the stored value. */
export type InterruptionChange = Omit<
  Interruption,
  'easeBack' | 'stillPossible'
> & {
  readonly easeBack?: boolean
  readonly stillPossible?: readonly StillPossibleSport[]
}

/** An Interruption as a Command adds it: one that leaves out stillPossible has none. */
export type InterruptionToAdd = Omit<Interruption, 'stillPossible'> & {
  readonly stillPossible?: readonly StillPossibleSport[]
}

/** The Sports as stored: each once, in a fixed order, so the same choice always compares equal. */
export const stillPossibleOf = (
  sports: readonly StillPossibleSport[] | undefined
): StillPossibleSport[] =>
  STILL_POSSIBLE_SPORTS.filter((sport) => sports?.includes(sport) === true)

export interface InterruptionEnd {
  readonly id: string
  readonly endsOn: string
}

export type InterruptionRefusal =
  | 'ends before start'
  | 'restriction needs medical type'
  | 'until cleared needs medical type'
  | 'ease back in needs busy'
  | 'still possible needs non-medical type'
  | 'ends later'
  | 'not found'
  | 'already exists'

const isMedical = (type: InterruptionType): boolean =>
  (MEDICAL_TYPES as readonly InterruptionType[]).includes(type)

// An illness, injury or surgery without a Restriction plans no training at all.
const strictnessOf = ({ restriction }: Pick<Interruption, 'restriction'>) =>
  strictness(restriction ?? 'no-training')

/** Whether an illness, injury or surgery already spares the Athlete all that another would: its days, at least as strictly. */
export const sparesAsMuch = (
  held: Interruption,
  other: InterruptionChange
): boolean =>
  isMedical(held.type) &&
  held.startsOn <= other.startsOn &&
  (held.endsOn === null ||
    (other.endsOn !== null && other.endsOn <= held.endsOn)) &&
  strictnessOf(held) >= strictnessOf(other)

export const whyRefused = (
  interruption: Interruption
): InterruptionRefusal | undefined => {
  const { type, startsOn, endsOn, restriction, easeBack, stillPossible } =
    interruption
  if (endsOn !== null && endsOn < startsOn) return 'ends before start'
  if (restriction !== null && !isMedical(type))
    return 'restriction needs medical type'
  if (endsOn === null && !isMedical(type))
    return 'until cleared needs medical type'
  if (easeBack && type !== 'busy') return 'ease back in needs busy'
  if (stillPossible.length > 0 && isMedical(type))
    return 'still possible needs non-medical type'
  return undefined
}

// Ending only ever shortens: a later last day is a change, not an end. It may be in the past, as Athletes often say afterwards that they were cleared.
export const ended = (
  current: Interruption,
  endsOn: string
): Interruption | InterruptionRefusal => {
  if (endsOn < current.startsOn) return 'ends before start'
  if (current.endsOn !== null && endsOn > current.endsOn) return 'ends later'
  return { ...current, endsOn }
}

/**
 * The Interruption with one day taken out, as the Athlete may train on it
 * after all: shortened at either end, split in two around a day in its
 * middle, the later part taking `splitId`, or gone when it was that day
 * alone. One that does not cover the day stays as it is.
 */
export const withoutDay = <
  T extends Pick<Interruption, 'id' | 'startsOn' | 'endsOn'>,
>(
  interruption: T,
  day: string,
  splitId: string
): T[] => {
  const { startsOn, endsOn } = interruption
  if (day < startsOn || (endsOn !== null && day > endsOn)) return [interruption]
  const before =
    startsOn < day ? [{ ...interruption, endsOn: addDays(day, -1) }] : []
  const after =
    endsOn === null || day < endsOn
      ? [
          {
            ...interruption,
            id: before.length === 0 ? interruption.id : splitId,
            startsOn: addDays(day, 1),
          },
        ]
      : []
  return [...before, ...after]
}

export const sameInterruption = (a: Interruption, b: Interruption): boolean =>
  a.id === b.id &&
  a.type === b.type &&
  a.startsOn === b.startsOn &&
  a.endsOn === b.endsOn &&
  a.restriction === b.restriction &&
  a.easeBack === b.easeBack &&
  a.stillPossible.join() === b.stillPossible.join()
