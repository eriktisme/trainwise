import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import type { AthletesEfforts } from './ports'

/** How hard the Athlete says an Activity felt, or null to take that back. */
export interface Rating {
  readonly activityId: string
  readonly effort: number | null
}

/*
 * Keeps how hard the Athlete says an Activity felt, as their own view apart
 * from what was measured, so it never changes the Activity. Any Activity of
 * theirs takes one, matched or not, and the same answer twice changes nothing.
 */
export const rateEffort = async (
  efforts: AthletesEfforts,
  rating: Rating
): Promise<MatchAnswer> => {
  if (!(await efforts.hasActivity(rating.activityId)))
    return refused('activity not found')
  await efforts.rate(rating.activityId, rating.effort)
  return ACCEPTED
}
