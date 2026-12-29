'use server'

import type { RaisedSpendCap, SpendCapRaise } from '@repo/contracts'

import { backend } from '../../../../backend'
import { operator } from '../../../../operator'
import type { Look } from '../tabs/tab'

/** Raises an Athlete's Spend Cap for this month, for the reason their page was opened; null when they are gone. */
export const raiseSpendCap = async (
  { athleteId, why }: Look,
  raise: SpendCapRaise
): Promise<RaisedSpendCap | null> =>
  backend().raiseSpendCap(await operator(), why, athleteId, raise)
