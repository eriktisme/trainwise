import {
  loadingWeeksUpTo,
  type PlanInput,
  planSeason,
  type Week,
} from '@/domain/engine'

import { dayNumber, dayOf } from '../days'
import { SCENARIOS } from './scenarios'

const kindOf = (week: Week): string =>
  week.reasons.some(({ code }) => code === 'rest-already-taken')
    ? `${week.kind}(rested)`
    : week.kind

/*
 * The novice's season drafted again on the Wednesday of each Week of its
 * Base and Build, as approving a Proposal mid-season does: the Weeks lived,
 * then the Draft's, which carries on their rhythm of three loading Weeks
 * and one recovery Week rather than counting afresh.
 */
export const renderRedrafts = (): string => {
  const input = SCENARIOS.novice as PlanInput
  const plan = planSeason(input)
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  return (
    plan.phases
      .filter((phase) => phase.kind === 'base' || phase.kind === 'build')
      .flatMap((phase) => phase.weeks)
      .map((week) => {
        const day = dayOf(dayNumber(week.startsOn) + 2)
        const loadingWeeksBefore = loadingWeeksUpTo(input, plan, day)
        const again = planSeason({
          ...input,
          startsOn: day,
          loadingWeeksBefore,
        })
        const lived = weeks.filter((each) => each.startsOn < week.startsOn)
        return `from ${day} after ${loadingWeeksBefore} loading Weeks: ${[
          ...lived.map(kindOf),
          '|',
          ...again.phases.flatMap((phase) => phase.weeks).map(kindOf),
        ].join(' ')}`
      })
      .join('\n') + '\n'
  )
}
