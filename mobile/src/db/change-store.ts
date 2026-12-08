/** Runs a callback before the next frame, and cancels one that has not run. */
export interface Frames {
  readonly request: (callback: () => void) => number
  readonly cancel: (frame: number) => void
}

/** A value read from the database, in the shape `useSyncExternalStore` takes. */
export interface ChangeStore<T> {
  readonly subscribe: (onChange: () => void) => () => void
  readonly getSnapshot: () => T
}

/**
 * Keeps what `read` answers until a table it reads changes, then reads again
 * at most once a frame, since SQLite tells of each row on its own. Every
 * reader of the same query moves to the new answer in that same frame: a
 * screen and the layout guarding it never see different answers from one
 * query, or a guard could send the screen back to itself.
 */
export const changeStore = <T>({
  read,
  watch,
  frames,
}: {
  readonly read: () => T
  /** Calls `changed` whenever a table `read` reads changes, until the returned stop runs. */
  readonly watch: (changed: () => void) => () => void
  readonly frames: Frames
}): ChangeStore<T> => {
  const readers = new Set<() => void>()
  let snapshot: { readonly value: T } | undefined
  let frame: number | undefined
  let stopWatching: (() => void) | undefined

  const changed = () => {
    frame ??= frames.request(() => {
      frame = undefined
      snapshot = undefined
      for (const onChange of readers) onChange()
    })
  }

  return {
    subscribe: (onChange) => {
      readers.add(onChange)
      if (stopWatching === undefined) {
        stopWatching = watch(changed)
        // A write between the first read and watching went unseen, so the check React makes after subscribing reads afresh.
        snapshot = undefined
      }
      return () => {
        readers.delete(onChange)
        if (readers.size > 0) return
        stopWatching?.()
        stopWatching = undefined
        if (frame !== undefined) frames.cancel(frame)
        frame = undefined
        // Unwatched, it could miss a change, so the next reader reads afresh.
        snapshot = undefined
      }
    },
    getSnapshot: () => {
      snapshot ??= { value: read() }
      return snapshot.value
    },
  }
}
