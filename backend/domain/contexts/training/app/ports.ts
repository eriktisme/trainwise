import type { NewActivity, ProviderActivity } from '../domain/activity'

export interface AthletesActivities {
  /** Skips an Activity already recorded, by its ID, and answers how many were new. */
  readonly record: (activities: readonly NewActivity[]) => Promise<number>
  /** Adds an Activity from a Provider, or replaces the one stored under its ID there, and answers how many were new or changed. */
  readonly recordFrom: (
    provider: string,
    activities: readonly ProviderActivity[],
    options?: {
      /** Skips one removed at a place in the Update after this, so a fetch begun before the removal never brings it back. */
      readonly notRemovedAfter?: number
    }
  ) => Promise<number>
  /** Removes the Activities stored under these IDs at the Provider, and answers how many there were. */
  readonly removeFrom: (
    provider: string,
    providerActivityIds: readonly string[]
  ) => Promise<number>
  /** Removes every Activity from the Provider, and answers how many there were. */
  readonly removeEveryOneFrom: (provider: string) => Promise<number>
  /** The last place in the Athlete's Update handed out so far. */
  readonly position: () => Promise<number>
  /** Numbers rows written without a place, such as by a Worker on older code. */
  readonly numberWaiting: () => Promise<void>
}
