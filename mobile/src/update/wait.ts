export interface Wait {
  /** Asks while anyone is subscribed, and stops when the last one leaves. */
  readonly subscribe: (onChange: () => void) => () => void
}

interface WaitOptions {
  /** Whether what the screen waits for has arrived. */
  readonly done: () => boolean
  /** Asks TrainWise for what has changed, such as an Update. */
  readonly update: () => unknown
  readonly everyMs: number
  /** After this, it asks only every `slowEveryMs`, so a screen left open does not keep the phone busy. */
  readonly slowAfterMs: number
  readonly slowEveryMs: number
  readonly now: () => number
}

/**
 * Asks again every `everyMs` while anyone is subscribed and `done` says no,
 * then less often, and never gives up, so what the screen waits for fills in
 * by itself whenever it arrives.
 */
export const waitUntil = ({
  done,
  update,
  everyMs,
  slowAfterMs,
  slowEveryMs,
  now,
}: WaitOptions): Wait => {
  let startedAt = now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()

  const stop = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  const next = () => {
    const slow = now() - startedAt >= slowAfterMs
    timer = setTimeout(tick, slow ? slowEveryMs : everyMs)
  }
  const tick = () => {
    timer = undefined
    if (done()) return
    void update()
    next()
  }

  return {
    subscribe: (onChange) => {
      listeners.add(onChange)
      // A screen opened again asks quickly again.
      if (timer === undefined && !done()) {
        startedAt = now()
        next()
      }
      return () => {
        listeners.delete(onChange)
        if (listeners.size === 0) stop()
      }
    },
  }
}
