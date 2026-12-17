import { type Consent, CONSENT_WORDING } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'

import { athletesCommands } from '@/domain/contexts/athletes'
import type { AthleteScope } from '@/domain/db/connection'

/** Agrees to each consent as the Athlete, as the app's Setup and Coach tab do, before anything reads their data or asks the Coach. */
export const agreeTo = async (
  athlete: AthleteScope,
  ...consents: readonly Consent[]
): Promise<void> => {
  for (const consent of consents)
    await athletesCommands.answerConsent(
      athlete,
      { consent, agreed: true, wording: CONSENT_WORDING[consent] },
      { id: uuidv7(), createdAt: new Date() }
    )
}
