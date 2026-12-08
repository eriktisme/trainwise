import { describe, expect, it } from 'vitest'

import { decodeCursor, encodeCursor } from './update-cursor'

describe('an Update cursor', () => {
  it('brings back the exact place it was made from', () => {
    expect(decodeCursor(encodeCursor(123_456_789))).toEqual({
      ok: true,
      position: 123_456_789,
    })
  })

  it('starts from the beginning without one', () => {
    expect(decodeCursor(undefined)).toEqual({ ok: true, position: null })
    expect(decodeCursor(encodeCursor(null))).toEqual({
      ok: true,
      position: null,
    })
  })

  it("starts a phone holding an older API's cursor from the beginning, rather than stopping its Updates", () => {
    const older = btoa(
      JSON.stringify([
        '2026-12-07T09:30:00.123456Z',
        '0193a1b2-0000-7000-8000-000000000001',
      ])
    ).replaceAll('=', '')

    expect(decodeCursor(older)).toEqual({ ok: true, position: null })
  })

  it('refuses one the API did not make', () => {
    expect(decodeCursor('not a cursor')).toEqual({ ok: false })
    expect(decodeCursor('p0')).toEqual({ ok: false })
    expect(decodeCursor(btoa(JSON.stringify(['yesterday', 'x'])))).toEqual({
      ok: false,
    })
  })
})
