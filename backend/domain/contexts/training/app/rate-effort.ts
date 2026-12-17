import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import type { AthletesEfforts } from './ports'
import { type ReviewPorts, reviewRated } from './review'

/** How hard the Athlete says an Activity felt, or null to take that back. */
export interface Rating {
  readonly activityId: string
  readonly effort: number | null
}

export interface RatePorts extends ReviewPorts {
  readonly efforts: AthletesEfforts
}

/*
 * Keeps how hard the Athlete says an Activity felt, as their own view apart
 * from what was measured, so it never changes the Activity. Any Activity of
 * theirs takes one, matched or not, and the same answer twice changes nothing.
 * A rating that changes what a Workout Review says asks the Coach to add to it.
 */
export const rateEffort = async (
  ports: RatePorts,
  rating: Rating
): Promise<MatchAnswer> => {
  const before = await ports.matches.activity(rating.activityId)
  if (before === null) return refused('activity not found')
  await ports.efforts.rate(rating.activityId, rating.effort)
  await reviewRated(ports, before, rating.effort)
  return ACCEPTED
}
