import type {
  CoachSettings,
  Consent,
  ConsentAnswer,
  Consents,
} from '@repo/contracts'

import type { Athlete } from '../domain/athlete'
import type { Availability } from '../domain/availability'
import type { SportsChoice } from '../domain/chosen-sports'
import type { Interruption } from '../domain/interruption'

export type FoundOrAdded =
  | { readonly outcome: 'found'; readonly athlete: Athlete }
  | { readonly outcome: 'added'; readonly athlete: Athlete }

export interface UsersAthlete {
  /** Safe under concurrent first requests: only one candidate is ever added. */
  readonly findOrAdd: (candidate: Athlete) => Promise<FoundOrAdded>
  /** True for a day after the User's account was erased. */
  readonly wasErased: () => Promise<boolean>
}

export interface AthleteProfiles {
  readonly addEmpty: () => Promise<void>
}

export interface AthletesAvailability {
  readonly read: () => Promise<Availability | undefined>
  readonly set: (availability: Availability) => Promise<void>
}

export interface AthletesChosenSports {
  /** Undefined until the Athlete first chooses. */
  readonly read: () => Promise<SportsChoice | undefined>
  readonly set: (choice: SportsChoice) => Promise<void>
}

export interface AthletesCoachSettings {
  /** Undefined until the Athlete first changes one; locks the row until the transaction ends. */
  readonly read: () => Promise<CoachSettings | undefined>
  /** Writes only the fields given, over what is stored or else the defaults. */
  readonly change: (changes: Partial<CoachSettings>) => Promise<void>
  /** Asks, in the same transaction, for the Missed Workouts left while it prepared none to be answered. */
  readonly answerMissedWorkouts: () => Promise<void>
}

export interface AthletesInterruptions {
  /** Locks the row until the transaction ends, so a check and its write see the same Interruption. */
  readonly find: (id: string) => Promise<Interruption | undefined>
  /** Adds nothing for an ID already used: `taken` when another Athlete's row holds it. */
  readonly add: (
    interruption: Interruption
  ) => Promise<'added' | 'already-added' | 'taken'>
  readonly replace: (interruption: Interruption) => Promise<void>
  readonly remove: (id: string) => Promise<void>
}

export interface AthletesConsents {
  readonly read: () => Promise<Consents>
  /** Keeps the answer and when it was given; app use is kept as the tracking choice every PostHog event checks. */
  readonly record: (
    consent: Consent,
    answer: ConsentAnswer,
    at: Date
  ) => Promise<void>
}
