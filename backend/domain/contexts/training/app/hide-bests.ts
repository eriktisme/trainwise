import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import type { HiddenBests } from './ports'

/** Whether an Activity's Best Efforts are left out of the Athlete's bests: all of them, or with `measure` the one over that distance or duration. */
export interface Hiding {
  readonly activityId: string
  readonly hidden: boolean
  readonly measure?: number
}

// The Provider echoes a distance as it measured it, such as 21097.50000001, so one matches within a metre.
const sameMeasure = (a: number, b: number) => Math.abs(a - b) < 1

/*
 * Leaves an Activity's Best Efforts out of the Athlete's bests, or brings
 * them back: for an effort the sanity check let through, such as a GPS
 * glitch. Only how bests are shown changes; the Activity itself stays.
 */
export const hideBests = async (
  bests: HiddenBests,
  { activityId, hidden, measure }: Hiding
): Promise<MatchAnswer> => {
  const held = await bests.of(activityId)
  if (held === undefined) return refused('activity not found')
  const others = held.hiddenEfforts.filter(
    (each) => measure === undefined || !sameMeasure(each, measure)
  )
  const next =
    measure === undefined
      ? // Showing the whole Activity again leaves an effort hidden on its own still hidden.
        { ...held, bestsHidden: hidden }
      : {
          ...held,
          hiddenEfforts: (hidden ? [...others, measure] : others).toSorted(
            (a, b) => a - b
          ),
        }
  const changed =
    next.bestsHidden !== held.bestsHidden ||
    next.hiddenEfforts.length !== held.hiddenEfforts.length
  if (changed) await bests.keep(activityId, next)
  return ACCEPTED
}
