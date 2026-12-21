import type {
  ChosenSport,
  Interruption,
  InterruptionRefusal,
  InterruptionType,
  Restriction,
  StillPossibleSport,
} from '@repo/contracts'

export const TYPES: readonly InterruptionType[] = [
  'holiday',
  'travel',
  'busy',
  'gear',
  'illness',
  'injury',
  'surgery',
]

export const TYPE_NAMES: Readonly<Record<InterruptionType, string>> = {
  holiday: 'Holiday',
  travel: 'Travel',
  busy: 'Busy',
  gear: 'Gear',
  illness: 'Illness',
  injury: 'Injury',
  surgery: 'Surgery',
}

/** The Restrictions a person picks from, and null for none, in the order the form lists them. */
export const LIMITS: readonly (Restriction | null)[] = [
  'no-training',
  'no-running',
  'easy-only',
  'easy-cycling-only',
  null,
]

export const LIMIT_NAMES: Readonly<Record<Restriction | 'none', string>> = {
  'no-training': 'No training at all',
  'no-running': 'No running',
  'easy-only': 'Easy training only',
  'easy-cycling-only': 'Easy cycling only',
  none: 'No limits',
}

const MEDICAL: readonly InterruptionType[] = ['illness', 'injury', 'surgery']

/** Only an illness, injury or surgery may carry a Restriction or run until cleared. */
export const isMedical = (type: InterruptionType): boolean =>
  MEDICAL.includes(type)

// The contract's bounds, so a Command the database cannot store never blocks the outbox.
const EARLIEST_DAY = '2000-01-01'
const LATEST_DAY = '2999-12-31'

const pad = (n: number) => String(n).padStart(2, '0')

/** A calendar day, YYYY-MM-DD, as the phone's own time zone has it. */
export const dayOf = (at: Date): string =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

/** Midnight at the start of a calendar day, in the phone's time zone. */
export const dateOf = (day: string): Date => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

/** The time off being added or changed, and whether Save has been tried. */
export interface TimeOffDraft {
  readonly type: InterruptionType | null
  readonly startsOn: string
  /** Null while it runs until cleared. */
  readonly endsOn: string | null
  /** Null for none, and undefined until one is picked for an illness, injury or surgery. */
  readonly restriction: Restriction | null | undefined
  readonly easeBack: boolean
  /** Not medical only: the Sports Still Possible on its days, none for no training. */
  readonly stillPossible: readonly StillPossibleSport[]
  readonly tried: boolean
}

/** The Sports Still Possible in the order the form lists them and TrainWise keeps them. */
export const STILL_POSSIBLE_SPORTS: readonly StillPossibleSport[] = [
  'running',
  'cycling',
]

export const SPORT_NAMES: Readonly<Record<StillPossibleSport, string>> = {
  running: 'Running',
  cycling: 'Cycling',
}

/**
 * The Sports the form offers as still possible: the Athlete's own running
 * and cycling, both before they first chose, and any the time off already
 * names, so nothing saved is hidden. TrainWise never plans a Sport they do
 * not train during time off that is not medical.
 */
export const sportsToOffer = (
  chosen: readonly ChosenSport[] | undefined,
  named: readonly StillPossibleSport[]
): StillPossibleSport[] =>
  STILL_POSSIBLE_SPORTS.filter(
    (sport) =>
      chosen === undefined || chosen.includes(sport) || named.includes(sport)
  )

/** A new piece of time off, starting today, until a type is picked. */
export const newDraft = (today: string): TimeOffDraft => ({
  type: null,
  startsOn: today,
  endsOn: today,
  restriction: undefined,
  easeBack: false,
  stillPossible: [],
  tried: false,
})

export const draftOf = (interruption: Interruption): TimeOffDraft => ({
  type: interruption.type,
  startsOn: interruption.startsOn,
  endsOn: interruption.endsOn,
  restriction: interruption.restriction,
  easeBack: interruption.easeBack ?? false,
  stillPossible: interruption.stillPossible ?? [],
  tried: false,
})

export type TimeOffEdit =
  | { readonly kind: 'type'; readonly type: InterruptionType }
  | { readonly kind: 'starts'; readonly on: string }
  | { readonly kind: 'ends'; readonly on: string }
  | { readonly kind: 'until cleared'; readonly on: boolean }
  | { readonly kind: 'restriction'; readonly restriction: Restriction | null }
  | { readonly kind: 'ease back'; readonly on: boolean }
  | {
      readonly kind: 'still possible'
      readonly sport: StillPossibleSport
      readonly on: boolean
    }
  | { readonly kind: 'tried' }

/**
 * The next form after one change. Picking a holiday, travel or a busy
 * period drops the Restriction and gives it a last day, picking an illness,
 * injury or surgery asks for its limits afresh, and moving the first day
 * past the last moves the last with it, so most refusals cannot happen.
 */
export const editTimeOff = (
  draft: TimeOffDraft,
  edit: TimeOffEdit
): TimeOffDraft => {
  switch (edit.kind) {
    case 'type':
      return isMedical(edit.type)
        ? {
            ...draft,
            type: edit.type,
            restriction:
              draft.type !== null && isMedical(draft.type)
                ? draft.restriction
                : undefined,
            easeBack: false,
            stillPossible: [],
          }
        : {
            ...draft,
            type: edit.type,
            restriction: null,
            endsOn: draft.endsOn ?? draft.startsOn,
            easeBack: edit.type === 'busy' && draft.easeBack,
          }
    case 'starts':
      return {
        ...draft,
        startsOn: edit.on,
        endsOn:
          draft.endsOn !== null && draft.endsOn < edit.on
            ? edit.on
            : draft.endsOn,
      }
    case 'ends':
      return { ...draft, endsOn: edit.on }
    case 'until cleared':
      if (draft.type === null || !isMedical(draft.type)) return draft
      return { ...draft, endsOn: edit.on ? null : draft.startsOn }
    case 'restriction':
      if (draft.type === null || !isMedical(draft.type)) return draft
      return { ...draft, restriction: edit.restriction }
    case 'ease back':
      if (draft.type !== 'busy') return draft
      return { ...draft, easeBack: edit.on }
    case 'still possible':
      if (draft.type === null || isMedical(draft.type)) return draft
      return {
        ...draft,
        stillPossible: STILL_POSSIBLE_SPORTS.filter((sport) =>
          sport === edit.sport ? edit.on : draft.stillPossible.includes(sport)
        ),
      }
  }
  return { ...draft, tried: true }
}

export type DraftProblem =
  | InterruptionRefusal
  | 'no type'
  | 'no limits chosen'
  | 'out of range'

const inRange = (day: string) => day >= EARLIEST_DAY && day <= LATEST_DAY

/** Why this time off cannot be saved, as the athletes context's rules say, or undefined. */
export const whyRefused = (draft: TimeOffDraft): DraftProblem | undefined => {
  const { type, startsOn, endsOn, restriction, easeBack, stillPossible } = draft
  if (type === null) return 'no type'
  if (restriction === undefined && isMedical(type)) return 'no limits chosen'
  if (!inRange(startsOn) || (endsOn !== null && !inRange(endsOn)))
    return 'out of range'
  if (endsOn !== null && endsOn < startsOn) return 'ends before start'
  if (restriction != null && !isMedical(type))
    return 'restriction needs medical type'
  if (endsOn === null && !isMedical(type))
    return 'until cleared needs medical type'
  if (easeBack && type !== 'busy') return 'ease back in needs busy'
  if (stillPossible.length > 0 && isMedical(type))
    return 'still possible needs non-medical type'
  return undefined
}

export const PROBLEM_WORDS: Readonly<Record<DraftProblem, string>> = {
  'no type': 'Choose what kind of time off this is.',
  'no limits chosen':
    'Choose what your doctor allows, or No limits if they set none.',
  'out of range': 'Choose days between the years 2000 and 2999.',
  'ends before start': 'The last day has to be on or after the first.',
  'restriction needs medical type':
    'Only an illness, injury or surgery has limits.',
  'until cleared needs medical type':
    'Only an illness, injury or surgery can run until you are cleared.',
  'ease back in needs busy': 'Only a busy period can ease back in afterwards.',
  'still possible needs non-medical type':
    'An illness, injury or surgery says what you can do through its limits.',
  'ends later': 'Ending can only make time off shorter.',
  'not found': 'This time off is no longer on this phone.',
  'already exists': 'This time off is already saved.',
}

/** The Interruption a valid draft saves as. */
export const interruptionOf = (
  id: string,
  draft: TimeOffDraft & { readonly type: InterruptionType }
): Interruption => ({
  id,
  type: draft.type,
  startsOn: draft.startsOn,
  endsOn: draft.endsOn,
  restriction: draft.restriction ?? null,
  easeBack: draft.easeBack,
  stillPossible: [...draft.stillPossible],
})

/**
 * Whether ending it today shortens it, the only way TrainWise lets an end
 * go: it has started, and runs until cleared or past today.
 */
export const canEndToday = (
  interruption: Interruption,
  today: string
): boolean =>
  interruption.startsOn <= today &&
  (interruption.endsOn === null || interruption.endsOn > today)

/** The same Interruption ended on a day, or undefined where the rules refuse it, as TrainWise does. */
export const endedOn = (
  interruption: Interruption,
  endsOn: string
): Interruption | undefined => {
  if (endsOn < interruption.startsOn) return undefined
  if (interruption.endsOn !== null && endsOn > interruption.endsOn)
    return undefined
  return { ...interruption, endsOn }
}
