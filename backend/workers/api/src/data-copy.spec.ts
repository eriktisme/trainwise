import { describe, expect, it, vi } from 'vitest'

import { streamOf } from './data-copy'

describe('sending a Data Copy', () => {
  it('breaks the answer off when a part cannot be read, so the phone never takes it for a whole one', async () => {
    const fault = new Error('the database went away')
    const onFault = vi.fn()
    const parts = (async function* () {
      yield 'second'
      throw fault
    })()

    const received: string[] = []
    const read = async () => {
      for await (const part of streamOf('first', parts, onFault))
        received.push(new TextDecoder().decode(part))
    }

    await expect(read()).rejects.toBe(fault)
    expect(received).toEqual(['first', 'second'])
    expect(onFault).toHaveBeenCalledWith(fault)
  })
})
