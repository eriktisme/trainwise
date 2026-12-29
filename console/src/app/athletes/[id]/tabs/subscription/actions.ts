'use server'

import type { SubscriptionTab } from '@repo/contracts'

import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'
import type { Look } from '../tab'

/** Reads what is stored of an Athlete's subscription beside RevenueCat's answer now, and their spend; null when the Athlete is gone. */
export const readSubscriptionTab = async ({
  athleteId,
  why,
}: Look): Promise<SubscriptionTab | null> =>
  backend().subscriptionOf(await operator(), why, athleteId)
