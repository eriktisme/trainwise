import type { Athlete } from '../domain/athlete'

export type FoundOrAdded =
  | { readonly outcome: 'found'; readonly athlete: Athlete }
  | { readonly outcome: 'added'; readonly athlete: Athlete }

/** The Athlete of the one User it was made for. */
export interface UsersAthlete {
  /**
   * The User's Athlete, adding `candidate` as it when the User has none.
   * Safe under concurrent first requests: only one candidate is ever added.
   */
  readonly findOrAdd: (candidate: Athlete) => Promise<FoundOrAdded>
}

/** The Athlete Profile of the one Athlete it was made for. */
export interface AthleteProfiles {
  /** Adds the Athlete's Athlete Profile, which holds nothing yet. */
  readonly addEmpty: () => Promise<void>
}
