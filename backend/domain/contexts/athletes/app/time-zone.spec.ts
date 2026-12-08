import { describe, expect, it } from 'vitest'

import { keepTimeZone } from './time-zone'

const stored = (initial: string | null) => {
  const zone = { current: initial, followed: 0 }
  return {
    zone,
    zones: {
      followDays: async () => {
        zone.followed += 1
      },
      set: async (timeZone: string) => {
        if (zone.current === timeZone) return false
        zone.current = timeZone
        return true
      },
    },
  }
}

describe("the Athlete's time zone", () => {
  it('follows the phone when it moves to another zone', async () => {
    const { zone, zones } = stored('Europe/Amsterdam')

    expect(await keepTimeZone(zones, 'America/New_York')).toBe('changed')
    expect(zone.current).toBe('America/New_York')
  })

  it('asks for the watch and matching to follow its days only when it changed', async () => {
    const { zone, zones } = stored(null)

    await keepTimeZone(zones, 'Europe/Amsterdam')
    await keepTimeZone(zones, 'Europe/Amsterdam')

    expect(zone.followed).toBe(1)
  })

  it('keeps the last good zone when the phone sends one nobody knows', async () => {
    const { zone, zones } = stored('Europe/Amsterdam')

    expect(await keepTimeZone(zones, 'Europe/Atlantis')).toBe('refused')
    expect(zone.current).toBe('Europe/Amsterdam')
  })
})
