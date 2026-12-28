import { Keyboard } from 'react-native'

import type { Database } from '@/db/database'

import { subscribeAgain } from './ended'
import { planStays } from './entitlement'

/**
 * Starts a change to the plan, or once access ended opens the way to
 * subscribe in its place, before anything is filled in. Every control that
 * starts one goes through here; one that only shows what the Athlete holds
 * does not. A change made before the phone knew is still refused by the API.
 */
export const startChange = <T>(db: Database, start: () => T): T | undefined => {
  if (!planStays(db)) return start()
  Keyboard.dismiss()
  subscribeAgain()
  return undefined
}
