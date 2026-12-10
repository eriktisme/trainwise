import type { CoachSettings } from '@repo/contracts'

import type { AthletesCoachSettings } from './ports'

const same = (a: CoachSettings, b: CoachSettings) =>
  (Object.keys(b) as (keyof CoachSettings)[]).every((key) => a[key] === b[key])

/** Replaces the Coach Settings as a whole; setting the same ones again changes nothing. */
export const setCoachSettings = async (
  coachSettings: AthletesCoachSettings,
  wanted: CoachSettings
): Promise<void> => {
  const current = await coachSettings.read()
  if (current === undefined || !same(current, wanted))
    await coachSettings.set(wanted)
}
