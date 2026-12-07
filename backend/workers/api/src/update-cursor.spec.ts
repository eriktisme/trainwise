import { describe, expect, it } from 'vitest'

import { decodeCursor, encodeCursor } from './update-cursor'

describe('an Update cursor', () => {
  it('brings back the exact position it was made from, microseconds included', () => {
    const position = {
      storedAt: '2026-12-07T09:30:00.123456Z',
      id: '0193a1b2-0000-7000-8000-000000000001',
    }

    expect(decodeCursor(encodeCursor(position))).toEqual({ ok: true, position })
  })

  it('starts from the beginning without one', () => {
    expect(decodeCursor(undefined)).toEqual({ ok: true, position: null })
    expect(decodeCursor(encodeCursor(null))).toEqual({
      ok: true,
      position: null,
    })
  })

  it('refuses one the API did not make', () => {
    expect(decodeCursor('not a cursor')).toEqual({ ok: false })
    expect(decodeCursor(btoa(JSON.stringify(['yesterday', 'x'])))).toEqual({
      ok: false,
    })
  })
})
