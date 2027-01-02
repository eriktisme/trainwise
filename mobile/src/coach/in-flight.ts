// Only in memory, so a turn the app closed on while it streamed is no longer flying once it opens again.
const flying = new Set<string>()

/** Marks a message as being sent; false when it already is, so it is never sent twice at once. */
export const takeOff = (id: string): boolean => {
  if (flying.has(id)) return false
  flying.add(id)
  return true
}

/** Marks a message as no longer being sent. */
export const land = (id: string): void => {
  flying.delete(id)
}

/** The IDs of the messages this app is sending now. Nothing tells of a change, so read it together with the turns, whose own changes do. */
export const inFlight = (): ReadonlySet<string> => flying
