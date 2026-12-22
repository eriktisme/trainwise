'use server'

import type { AuditTab } from '@repo/contracts'

import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'
import type { Look } from '../tab'

/** Reads one page of an Athlete's audit lines, from `before` on when given; null when the Athlete is gone. */
export const readAuditTab = async (
  { athleteId, why }: Look,
  before?: number
): Promise<AuditTab | null> =>
  backend().auditLinesOf(await operator(), why, athleteId, before)
