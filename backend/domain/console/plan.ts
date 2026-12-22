import type { AuditWhy, SeasonPlanTab } from '@repo/contracts'

import { timeZoneOf } from '@/domain/contexts/athletes'
import {
  goalEventDatesFrom,
  proposalStandingsOf,
  versionStandingsOf,
  weekOf,
} from '@/domain/contexts/planning'
import { trainingLoadDoneBetween } from '@/domain/contexts/training'
import type { ConsoleConnection } from '@/domain/db/connection'
import { addDays } from '@/domain/engine'
import { dayIn, isoInstant, recordedZone } from '@/domain/platform/time-zone'

import { bounded, MOST_ROWS } from './bounded'
import { lookAt } from './look'

const instantOrNull = (at: Date | null): string | null =>
  at === null ? null : isoInstant(at)

/** Opens the Season Plan tab of an Athlete's page. */
export const openSeasonPlanTab = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  now = new Date()
): Promise<SeasonPlanTab | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_plan_tab', athleteId },
    async (scope) => {
      const timeZone = await timeZoneOf(scope)
      const today = dayIn(now, recordedZone(timeZone))
      const startsOn = weekOf(today)
      const endsOn = addDays(startsOn, 6)
      const done = await trainingLoadDoneBetween(scope, startsOn, endsOn)
      const versions = await versionStandingsOf(scope)
      const proposals = await proposalStandingsOf(scope, MOST_ROWS + 1)
      return {
        week: {
          startsOn,
          endsOn,
          timeZone,
          doneLoad: [...done.values()].reduce((sum, load) => sum + load, 0),
        },
        planAccepted: versions.some(({ standing }) => standing === 'current'),
        goalEvents: await goalEventDatesFrom(scope, today),
        versions: bounded(
          versions.map((version) => ({
            ...version,
            draftedAt: isoInstant(version.draftedAt),
            answeredAt: instantOrNull(version.answeredAt),
          }))
        ),
        proposals: bounded(
          proposals.map((proposal) => ({
            ...proposal,
            draftedAt: isoInstant(proposal.draftedAt),
            answeredAt: instantOrNull(proposal.answeredAt),
          }))
        ),
      }
    }
  )
