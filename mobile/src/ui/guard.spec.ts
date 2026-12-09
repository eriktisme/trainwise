import { describe, expect, it } from 'vitest'

import { createGuard } from './guard'

const later = () => {
  const { promise, resolve } = Promise.withResolvers<void>()
  return { promise, finish: () => resolve() }
}

describe('createGuard', () => {
  it('ignores a second tap while the first is still sending, so nothing goes twice', async () => {
    const guard = createGuard()
    const sending = later()
    let sends = 0
    const send = () => {
      sends += 1
      return sending.promise
    }

    const first = guard(send)
    const second = guard(send)
    sending.finish()
    await first

    expect(second).toBeUndefined()
    expect(sends).toBe(1)
  })

  it('takes a tap again once the work is done, even when it failed', async () => {
    const guard = createGuard()
    let sends = 0
    const failing = () => {
      sends += 1
      return Promise.reject(new Error('offline'))
    }

    await guard(failing)
    await guard(failing)

    expect(sends).toBe(2)
  })
})
