'use server'

import type {
  AthleteChecks,
  ConnectAgain,
  DidAgain,
  DoneAgain,
} from '@repo/contracts'

import { backend } from '../../../../backend'
import { operator } from '../../../../operator'
import type { Look } from '../tabs/tab'

/** Has a job done again for an Athlete, for the reason their page was opened; null when they are gone. */
export const doAgain = async (
  { athleteId, why }: Look,
  what: DoneAgain
): Promise<DidAgain | null> =>
  backend().doAgain(await operator(), why, athleteId, what)

/** Emails an Athlete where to connect again, for the reason their page was opened; null when they are gone. */
export const emailToConnectAgain = async ({
  athleteId,
  why,
}: Look): Promise<ConnectAgain | null> =>
  backend().emailToConnectAgain(await operator(), why, athleteId)

/** Runs an Athlete's checks again; null when they are gone. */
export const runChecks = async ({
  athleteId,
  why,
}: Look): Promise<AthleteChecks | null> =>
  backend().checksOf(await operator(), why, athleteId)
