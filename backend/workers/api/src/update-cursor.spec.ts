import { describe, expect, it } from 'vitest'

import { decodeCursor, encodeCursor } from './update-cursor'

describe('an Update cursor', () => {
  it('brings back the exact place it was made from', () => {
    for (const place of [
      { position: 123_456_789, coach: 42 },
      { position: 123_456_789, coach: null },
      { position: null, coach: 7 },
    ])
      expect(decodeCursor(encodeCursor(place))).toEqual({ ok: true, ...place })
  })

  it('starts from the beginning without one', () => {
    const start = { ok: true, position: null, coach: null }
    expect(decodeCursor(undefined)).toEqual(start)
    expect(decodeCursor(encodeCursor({ position: null, coach: null }))).toEqual(
      start
    )
  })

  it("sends every Coach turn to a phone holding a cursor from before them, from the Activities' place it reached", () => {
    expect(decodeCursor('p812')).toEqual({
      ok: true,
      position: 812,
      coach: null,
    })
  })

  it("starts a phone holding an older API's cursor from the beginning, rather than stopping its Updates", () => {
    const older = btoa(
      JSON.stringify([
        '2026-12-07T09:30:00.123456Z',
        '0193a1b2-0000-7000-8000-000000000001',
      ])
    ).replaceAll('=', '')

    expect(decodeCursor(older)).toEqual({
      ok: true,
      position: null,
      coach: null,
    })
  })

  it('refuses one the API did not make', () => {
    expect(decodeCursor('not a cursor')).toEqual({ ok: false })
    expect(decodeCursor('p0')).toEqual({ ok: false })
    expect(decodeCursor('p3c0')).toEqual({ ok: false })
    expect(decodeCursor(btoa(JSON.stringify(['yesterday', 'x'])))).toEqual({
      ok: false,
    })
  })
})
