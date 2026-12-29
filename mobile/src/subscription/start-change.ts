import type { CommandName, CommandPayload } from '@repo/contracts'
import { router } from 'expo-router'
import { Keyboard } from 'react-native'

import type { Database } from '@/db/database'
import { saveWithAccess } from '@/outbox/send'

import { subscribeAgain } from './ended'
import { planStays } from './entitlement'

/** Saves a change that needs access, as `saveChange` does the rest. */
export type Write = <N extends CommandName>(command: {
  readonly name: N
  readonly payload: CommandPayload<N>
}) => string

/**
 * Starts a change to the plan, or once access ended opens the way to
 * subscribe in its place, before anything is filled in. It alone hands out
 * the way to save one, so no control can go round it. A change made before
 * the phone knew is still refused by the API.
 */
export const startChange = <T>(
  db: Database,
  start: (write: Write) => T,
  from: 'screen' | 'sheet' = 'screen'
): T | undefined => {
  if (!planStays(db)) return start((command) => saveWithAccess(db, command))
  Keyboard.dismiss()
  if (from === 'sheet') router.back()
  subscribeAgain()
  return undefined
}
