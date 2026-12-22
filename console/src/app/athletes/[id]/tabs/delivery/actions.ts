'use server'

import type { DeliveryTab } from '@repo/contracts'

import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'
import type { Look } from '../tab'

/** Reads an Athlete's Connections, recent Activities and Deliveries; null when the Athlete is gone. */
export const readDeliveryTab = async ({
  athleteId,
  why,
}: Look): Promise<DeliveryTab | null> =>
  backend().deliveryOf(await operator(), why, athleteId)
