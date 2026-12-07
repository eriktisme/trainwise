export type Waiting = 'waiting' | 'gave up'

export interface Wait {
  readonly subscribe: (onChange: () => void) => () => void
  readonly state: () => Waiting
  /** Starts waiting again, for as long again, after it gave up. */
  readonly retry: () => void
}

interface WaitOptions {
  /** Whether what the screen waits for has arrived. */
  readonly done: () => boolean
  /** Asks TrainWise for what has changed, such as an Update. */
  readonly update: () => unknown
  readonly everyMs: number
  /** How long to wait before saying it has not arrived. */
  readonly limitMs: number
  readonly now: () => number
}

/**
 * Asks again every `everyMs` while anyone is subscribed and `done` says
 * no, and gives up after `limitMs`, so a screen never waits for ever.
 */
export const waitUntil = ({
  done,
  update,
  everyMs,
  limitMs,
  now,
}: WaitOptions): Wait => {
  let state: Waiting = 'waiting'
  let startedAt = now()
  let timer: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()

  const stop = () => {
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
  }
  const tick = () => {
    if (done()) return stop()
    if (now() - startedAt >= limitMs) {
      stop()
      state = 'gave up'
      for (const listener of listeners) listener()
      return undefined
    }
    void update()
    return undefined
  }
  const start = () => {
    if (timer === undefined && state === 'waiting' && listeners.size > 0)
      timer = setInterval(tick, everyMs)
  }

  return {
    subscribe: (onChange) => {
      listeners.add(onChange)
      start()
      return () => {
        listeners.delete(onChange)
        if (listeners.size === 0) stop()
      }
    },
    state: () => state,
    retry: () => {
      state = 'waiting'
      startedAt = now()
      void update()
      start()
      for (const listener of listeners) listener()
    },
  }
}
