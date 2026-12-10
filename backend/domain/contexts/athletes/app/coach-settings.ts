import { type CoachSettings, DEFAULT_COACH_SETTINGS } from '@repo/contracts'

import type { AthletesCoachSettings } from './ports'

/**
 * Changes only the Coach Settings the payload names, so two phones that
 * changed different ones offline both keep theirs; the same again changes
 * nothing. Turning preparing Proposals back on answers the Missed Workouts
 * left open meanwhile.
 */
export const setCoachSettings = async (
  coachSettings: AthletesCoachSettings,
  wanted: Partial<CoachSettings>
): Promise<void> => {
  const stored = await coachSettings.read()
  const current = stored ?? DEFAULT_COACH_SETTINGS
  const changes = Object.fromEntries(
    Object.entries(wanted).filter(
      ([key, value]) =>
        value !== undefined && current[key as keyof CoachSettings] !== value
    )
  ) as Partial<CoachSettings>
  if (stored !== undefined && Object.keys(changes).length === 0) return
  await coachSettings.change(stored === undefined ? wanted : changes)
  if (changes.prepareProposals === true)
    await coachSettings.answerMissedWorkouts()
}
