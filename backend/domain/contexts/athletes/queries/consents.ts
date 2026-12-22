import type { ConsentAnswer, Consents } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import type { AthleteScope, ConsoleScope } from '@/domain/db/connection'

import { athleteProfiles } from '../adapters/tables'

const answerOf = (
  agreed: boolean | null,
  wording: number | null
): ConsentAnswer | null =>
  agreed === null || wording === null ? null : { agreed, wording }

/** What the Athlete agreed to, for the Update; every answer is null until they gave one. */
export const consentsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Consents> => {
  const [row] = await tx
    .select({
      trackingChoice: athleteProfiles.trackingChoice,
      trackingWording: athleteProfiles.trackingWording,
      healthDataAgreedAt: athleteProfiles.healthDataAgreedAt,
      healthDataWording: athleteProfiles.healthDataWording,
      coachAgreed: athleteProfiles.coachAgreed,
      coachWording: athleteProfiles.coachWording,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.athleteId, athleteId))
  if (row === undefined) return { healthData: null, coach: null, appUse: null }
  return {
    healthData: answerOf(
      row.healthDataAgreedAt === null ? null : true,
      row.healthDataWording
    ),
    coach: answerOf(row.coachAgreed, row.coachWording),
    appUse: answerOf(
      row.trackingChoice === null ? null : row.trackingChoice === 'granted',
      row.trackingWording
    ),
  }
}

/** Whether the Athlete agreed to TrainWise using their training and health data; without it nothing is imported or read. */
export const agreedToHealthData = async (
  athlete: AthleteScope
): Promise<boolean> => (await consentsOf(athlete)).healthData !== null

/** Whether the Coach may send what it needs to Anthropic; without it nothing calls Claude. Reads only that answer, the one consent the console's role may read. */
export const agreedToCoach = async ({
  tx,
  athleteId,
}: AthleteScope | ConsoleScope): Promise<boolean> => {
  const [row] = await tx
    .select({
      agreed: athleteProfiles.coachAgreed,
      wording: athleteProfiles.coachWording,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.athleteId, athleteId))
  return row !== undefined && answerOf(row.agreed, row.wording)?.agreed === true
}
