import type { NewActivity, ProviderActivity } from '../domain/activity'

export interface AthletesActivities {
  /** Skips an Activity already recorded, by its ID, and answers how many were new. */
  readonly record: (activities: readonly NewActivity[]) => Promise<number>
  /** Skips an Activity already recorded from the same Provider, by its ID there, and answers how many were new. */
  readonly recordFrom: (
    provider: string,
    activities: readonly ProviderActivity[]
  ) => Promise<number>
}
