'use server'

import type { SeasonPlanTab } from '@repo/contracts'

import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'
import type { Look } from '../tab'

/** Reads what the Season Plan tab shows of an Athlete; null when the Athlete is gone. */
export const readPlanTab = async ({
  athleteId,
  why,
}: Look): Promise<SeasonPlanTab | null> =>
  backend().seasonPlanOf(await operator(), why, athleteId)
