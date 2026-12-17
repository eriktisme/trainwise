import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import type { HiddenBests } from './ports'

/** Whether an Activity's Best Efforts are left out of the Athlete's bests. */
export interface Hiding {
  readonly activityId: string
  readonly hidden: boolean
}

/*
 * Leaves an Activity's Best Efforts out of the Athlete's bests, or brings
 * them back: for an effort the sanity check let through, such as a GPS
 * glitch. Only how bests are shown changes; the Activity itself stays.
 */
export const hideBests = async (
  bests: HiddenBests,
  { activityId, hidden }: Hiding
): Promise<MatchAnswer> =>
  (await bests.hide(activityId, hidden))
    ? ACCEPTED
    : refused('activity not found')
