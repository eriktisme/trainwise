import type { NewActivity } from '../domain/activity'

export interface AthletesActivities {
  /** Skips an Activity already recorded, by its ID, and answers how many were new. */
  readonly record: (activities: readonly NewActivity[]) => Promise<number>
}
