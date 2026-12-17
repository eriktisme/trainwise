import { useSyncExternalStore } from 'react'

/*
 * The Workouts an Update marked done while the app was in front, so today's
 * card settles its Done mark in for those only. Kept in memory: opening the
 * app later shows them done without a replay.
 */
const landed = new Set<string>()
const listeners = new Set<() => void>()

/** The Workouts done after an Update that were not done before it. */
export const newlyDone = (
  before: ReadonlySet<string>,
  after: ReadonlySet<string>
): string[] => [...after].filter((id) => !before.has(id))

/** Remembers Workouts that just landed while the Athlete had the app open. */
export const land = (ids: readonly string[]): void => {
  for (const id of ids) landed.add(id)
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether this Workout turned done while the app was open. */
export const useLanded = (workoutId: string | undefined): boolean =>
  useSyncExternalStore(
    subscribe,
    () => workoutId !== undefined && landed.has(workoutId)
  )
