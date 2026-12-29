'use server'

import type { TimelineTab } from '@repo/contracts'

import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'
import type { Look } from '../tab'

/** Reads what happened to an Athlete, newest first; null when the Athlete is gone. */
export const readTimelineTab = async ({
  athleteId,
  why,
}: Look): Promise<TimelineTab | null> =>
  backend().timelineOf(await operator(), why, athleteId)
