import { type PlanInput, planSeason, renderPlan } from '@/domain/engine'

import novice from './inputs/novice.json'

/*
 * The novice starting on a Thursday after a big Tuesday and Wednesday, with
 * only Saturday and an hour a week, and their holiday ending on the Friday
 * before one: the first Week has no room for even one session and says why,
 * and the holiday's Week, too small for any session, keeps one of the least
 * minutes rather than none.
 */
const ONE_DAY_FREE: PlanInput = {
  ...(novice as PlanInput),
  startsOn: '2027-01-07',
  availability: {
    hoursPerWeek: 1,
    preferredDays: [{ day: 'saturday', times: ['morning'] }],
    doubleDays: [],
    gymAccess: false,
  },
  recentActivities: [
    ...(novice as PlanInput).recentActivities,
    { on: '2027-01-05', sport: 'running', trainingLoad: 120 },
    { on: '2027-01-06', sport: 'running', trainingLoad: 120 },
  ],
  recentRuns: [
    ...((novice as PlanInput).recentRuns ?? []),
    { on: '2027-01-05', minutes: 100 },
    { on: '2027-01-06', minutes: 100 },
  ],
  interruptions: (novice as PlanInput).interruptions.map((each) => ({
    ...each,
    endsOn: '2027-02-19',
  })),
}

export const renderOneDayFree = (): string =>
  renderPlan(planSeason(ONE_DAY_FREE))
