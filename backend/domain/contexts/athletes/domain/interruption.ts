export const INTERRUPTION_TYPES = [
  'holiday',
  'travel',
  // Work, family or the rest of life: like a holiday, it has dates and no Restriction.
  'busy',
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
  /** A busy period only: whether training eases back in once it ends. */
  readonly easeBack: boolean
}

/** A change as the phone sends it: one that leaves out easeBack keeps the stored value. */
export type InterruptionChange = Omit<Interruption, 'easeBack'> & {
  readonly easeBack?: boolean
}

export interface InterruptionEnd {
  readonly id: string
  readonly endsOn: string
}

export type InterruptionRefusal =
  | 'ends before start'
  | 'restriction needs medical type'
  | 'until cleared needs medical type'
  | 'ease back in needs busy'
  | 'ends later'
  | 'not found'
  | 'already exists'

const isMedical = (type: InterruptionType): boolean =>
  (MEDICAL_TYPES as readonly InterruptionType[]).includes(type)

export const whyRefused = (
  interruption: Interruption
): InterruptionRefusal | undefined => {
  const { type, startsOn, endsOn, restriction, easeBack } = interruption
  if (endsOn !== null && endsOn < startsOn) return 'ends before start'
  if (restriction !== null && !isMedical(type))
    return 'restriction needs medical type'
  if (endsOn === null && !isMedical(type))
    return 'until cleared needs medical type'
  if (easeBack && type !== 'busy') return 'ease back in needs busy'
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

const DAY_MS = 86_400_000

const dayAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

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
    startsOn < day ? [{ ...interruption, endsOn: dayAfter(day, -1) }] : []
  const after =
    endsOn === null || day < endsOn
      ? [
          {
            ...interruption,
            id: before.length === 0 ? interruption.id : splitId,
            startsOn: dayAfter(day, 1),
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
  a.easeBack === b.easeBack
