import type { Athlete } from '../domain/athlete'
import type { Availability } from '../domain/availability'
import type { Interruption } from '../domain/interruption'

export type FoundOrAdded =
  | { readonly outcome: 'found'; readonly athlete: Athlete }
  | { readonly outcome: 'added'; readonly athlete: Athlete }

export interface UsersAthlete {
  /** Safe under concurrent first requests: only one candidate is ever added. */
  readonly findOrAdd: (candidate: Athlete) => Promise<FoundOrAdded>
}

export interface AthleteProfiles {
  readonly addEmpty: () => Promise<void>
}

export interface AthletesAvailability {
  readonly read: () => Promise<Availability | undefined>
  readonly set: (availability: Availability) => Promise<void>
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
