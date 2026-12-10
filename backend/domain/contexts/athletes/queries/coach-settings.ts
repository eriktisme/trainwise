import { type CoachSettings, DEFAULT_COACH_SETTINGS } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { coachSettings } from '../adapters/tables'

const lockedRow = async (
  { tx, athleteId }: AthleteScope,
  lock?: 'share' | 'update'
) => {
  const query = tx
    .select()
    .from(coachSettings)
    .where(eq(coachSettings.athleteId, athleteId))
  const [row] = await (lock === undefined ? query : query.for(lock))
  return row
}

/** Undefined until the Athlete first changes one, so the phone can tell. */
export const storedCoachSettingsOf = async (
  athlete: AthleteScope,
  lock?: 'share' | 'update'
): Promise<CoachSettings | undefined> => {
  const row = await lockedRow(athlete, lock)
  if (row === undefined) return undefined
  const { athleteId: _athlete, proposalsOffAt: _off, ...settings } = row
  return settings
}

/**
 * What the Coach follows: the Athlete's own, or the defaults before they
 * change any. Held until the transaction ends, so a change waits for what
 * the Coach does under the settings it read.
 */
export const coachSettingsOf = async (
  athlete: AthleteScope
): Promise<CoachSettings> =>
  (await storedCoachSettingsOf(athlete, 'share')) ?? DEFAULT_COACH_SETTINGS

/** When the Athlete turned off preparing Proposals, or null while it prepares them. */
export const proposalsOffAtOf = async (
  athlete: AthleteScope
): Promise<Date | null> => {
  const row = await lockedRow(athlete, 'share')
  if (row === undefined || row.prepareProposals) return null
  return row.proposalsOffAt ?? new Date(0)
}
