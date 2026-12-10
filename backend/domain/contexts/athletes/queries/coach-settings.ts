import { type CoachSettings, DEFAULT_COACH_SETTINGS } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { coachSettings } from '../adapters/tables'

/** Undefined until the Athlete first changes one, so the phone can tell. */
export const storedCoachSettingsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<CoachSettings | undefined> => {
  const [row] = await tx
    .select()
    .from(coachSettings)
    .where(eq(coachSettings.athleteId, athleteId))
  if (row === undefined) return undefined
  const { athleteId: _athlete, ...settings } = row
  return settings
}

/** What the Coach follows: the Athlete's own, or the defaults before they change any. */
export const coachSettingsOf = async (
  athlete: AthleteScope
): Promise<CoachSettings> =>
  (await storedCoachSettingsOf(athlete)) ?? DEFAULT_COACH_SETTINGS
