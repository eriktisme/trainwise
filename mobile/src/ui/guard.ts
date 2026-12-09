/**
 * Runs `work` only while no earlier work is still running, so a second tap
 * on a button that sends something sends nothing. Work that returns a
 * promise counts as running until it settles; anything else is done at once.
 * Returns a promise that settles with the work, never rejecting, since the
 * work reports its own failures; or undefined when nothing is left running.
 */
export type Guard = (work: () => unknown) => Promise<void> | undefined

export const createGuard = (): Guard => {
  let busy = false
  return (work) => {
    if (busy) return undefined
    const result = work()
    if (!(result instanceof Promise)) return undefined
    busy = true
    const settle = () => {
      busy = false
    }
    return result.then(settle, settle)
  }
}
