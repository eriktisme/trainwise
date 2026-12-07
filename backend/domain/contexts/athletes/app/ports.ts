import type { Athlete } from '../domain/athlete'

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
