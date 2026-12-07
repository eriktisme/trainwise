export const INTERRUPTION_TYPES = [
  'holiday',
  'travel',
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

// Days are calendar dates, YYYY-MM-DD, in the Athlete's own time zone, so they compare as text.
export interface Interruption {
  readonly id: string
  readonly type: InterruptionType
  readonly startsOn: string
  /** Null while it runs until cleared. */
  readonly endsOn: string | null
  readonly restriction: Restriction | null
}

export interface InterruptionEnd {
  readonly id: string
  readonly endsOn: string
}

export type InterruptionRefusal =
  | 'ends before start'
  | 'restriction needs medical type'
  | 'until cleared needs medical type'
  | 'ends later'
  | 'not found'
  | 'already exists'

const isMedical = (type: InterruptionType): boolean =>
  (MEDICAL_TYPES as readonly InterruptionType[]).includes(type)

export const whyRefused = (
  interruption: Interruption
): InterruptionRefusal | undefined => {
  const { type, startsOn, endsOn, restriction } = interruption
  if (endsOn !== null && endsOn < startsOn) return 'ends before start'
  if (restriction !== null && !isMedical(type))
    return 'restriction needs medical type'
  if (endsOn === null && !isMedical(type))
    return 'until cleared needs medical type'
  return undefined
}

// Ending only ever shortens: a later last day is a change, not an end.
export const ended = (
  current: Interruption,
  endsOn: string
): Interruption | InterruptionRefusal => {
  if (endsOn < current.startsOn) return 'ends before start'
  if (current.endsOn !== null && endsOn > current.endsOn) return 'ends later'
  return { ...current, endsOn }
}

export const sameInterruption = (a: Interruption, b: Interruption): boolean =>
  a.id === b.id &&
  a.type === b.type &&
  a.startsOn === b.startsOn &&
  a.endsOn === b.endsOn &&
  a.restriction === b.restriction
