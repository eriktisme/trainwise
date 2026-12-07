import { applyAdd, applyChange, applyRemove } from '@/goal-events/rows'

import type { Applies } from './replay'

/**
 * What each Command does to the phone's own tables, next to its name in
 * `@repo/contracts`. Type-check fails while a Command has none, as the API's
 * registry does for handlers.
 */
export const COMMAND_APPLIES = {
  // It changes nothing TrainWise sends the phone.
  noop: () => undefined,
  addGoalEvent: applyAdd,
  changeGoalEvent: applyChange,
  removeGoalEvent: applyRemove,
  // The phone keeps no Availability or Interruptions until their screens, #32, give them tables.
  setAvailability: () => undefined,
  addInterruption: () => undefined,
  changeInterruption: () => undefined,
  endInterruption: () => undefined,
} satisfies Applies
