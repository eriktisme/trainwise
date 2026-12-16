import { describe, expect, it } from 'vitest'

import { type FlagStore, flagReader } from './flags'

// The phone's key-value store, as it outlives a restart.
const phoneStore = (): FlagStore => {
  const kept = new Map<string, string>()
  return {
    getItemSync: (key) => kept.get(key) ?? null,
    setItemSync: (key, value) => {
      kept.set(key, value)
    },
    removeItemSync: (key) => {
      kept.delete(key)
    },
  }
}

describe('a feature flag', () => {
  it('is off before PostHog has ever answered', () => {
    expect(flagReader(phoneStore()).isOn('new-feature')).toBe(false)
  })

  it('is on once PostHog says so, and off again once it stops', () => {
    const flags = flagReader(phoneStore())

    flags.remember({ flags: ['new-feature'], errorsLoading: false })
    const turnedOn = flags.isOn('new-feature')
    flags.remember({ flags: [], errorsLoading: false })

    expect(turnedOn).toBe(true)
    expect(flags.isOn('new-feature')).toBe(false)
  })

  it('keeps the last answer when PostHog cannot be reached', () => {
    const flags = flagReader(phoneStore())

    flags.remember({ flags: ['new-feature'], errorsLoading: false })
    flags.remember({ flags: [], errorsLoading: true })

    expect(flags.isOn('new-feature')).toBe(true)
  })

  it('keeps the last answer after the app restarts offline', () => {
    const store = phoneStore()
    flagReader(store).remember({ flags: ['new-feature'], errorsLoading: false })

    expect(flagReader(store).isOn('new-feature')).toBe(true)
  })

  it("forgets the last person's answer on signing out", () => {
    const store = phoneStore()
    flagReader(store).remember({ flags: ['new-feature'], errorsLoading: false })

    flagReader(store).forget()

    expect(flagReader(store).isOn('new-feature')).toBe(false)
  })
})
