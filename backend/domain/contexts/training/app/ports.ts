import type { NewActivity } from '../domain/activity'

/** The Activities of the one Athlete it was made for. */
export interface AthletesActivities {
  /**
   * Records each Activity the Athlete does not have yet, by its ID, so
   * recording the same ones again changes nothing. Answers how many it added.
   */
  readonly record: (activities: readonly NewActivity[]) => Promise<number>
}
