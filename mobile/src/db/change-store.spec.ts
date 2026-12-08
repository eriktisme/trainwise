import { describe, expect, it } from 'vitest'

import { changeStore } from './change-store'

// A table the store watches, and frames that run only when the spec says.
const setUp = () => {
  const table = { rows: 0, changed: undefined as (() => void) | undefined }
  const pending = new Map<number, () => void>()
  let next = 0
  let reads = 0
  const store = changeStore({
    read: () => {
      reads += 1
      return { rows: table.rows }
    },
    watch: (changed) => {
      table.changed = changed
      return () => {
        table.changed = undefined
      }
    },
    frames: {
      request: (callback) => {
        next += 1
        pending.set(next, callback)
        return next
      },
      cancel: (frame) => pending.delete(frame),
    },
  })
  const write = (rows: number) => {
    table.rows = rows
    table.changed?.()
  }
  const runFrame = () => {
    const callbacks = [...pending.values()]
    pending.clear()
    for (const callback of callbacks) callback()
  }
  return { store, write, runFrame, reads: () => reads }
}

describe('changeStore', () => {
  it('moves every reader to a change together, so a screen never sees it before the layout that guards it', () => {
    const { store, write, runFrame } = setUp()
    const seen: number[] = []
    store.subscribe(() => seen.push(store.getSnapshot().rows))
    store.subscribe(() => seen.push(store.getSnapshot().rows))
    expect(store.getSnapshot().rows).toBe(0)

    write(1)
    // A screen re-rendering for its own reasons before the frame still sees what its layout last saw.
    expect(store.getSnapshot().rows).toBe(0)

    runFrame()
    expect(seen).toEqual([1, 1])
    expect(store.getSnapshot().rows).toBe(1)
  })

  it('reads once a frame, however many rows changed', () => {
    const { store, write, runFrame, reads } = setUp()
    store.subscribe(() => store.getSnapshot())
    store.getSnapshot()

    for (let rows = 1; rows <= 100; rows += 1) write(rows)
    runFrame()

    expect(reads()).toBe(2)
    expect(store.getSnapshot().rows).toBe(100)
  })

  it('reads afresh for a reader that comes after a change no one was watching', () => {
    const { store, write } = setUp()
    const stop = store.subscribe(() => {})
    expect(store.getSnapshot().rows).toBe(0)
    stop()

    write(3)

    expect(store.getSnapshot().rows).toBe(3)
  })
})
