import type { Applies } from './replay'

/**
 * What each Command does to the phone's own tables, next to its name in
 * `@repo/contracts`. Type-check fails while a Command has none, as the API's
 * registry does for handlers.
 */
export const COMMAND_APPLIES = {
  // It changes nothing TrainWise sends the phone.
  noop: () => undefined,
  // The phone keeps no Goal Events until their screen, #31, gives them a table.
  addGoalEvent: () => undefined,
  changeGoalEvent: () => undefined,
  removeGoalEvent: () => undefined,
} satisfies Applies
