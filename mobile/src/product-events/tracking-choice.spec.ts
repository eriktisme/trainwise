import type { TrackingChoice } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { keepTrackingChoice } from './tracking-choice'

const phone = () => {
  const items = new Map<string, string>()
  const saved: string[] = []
  const store = {
    getItemSync: (key: string) => items.get(key) ?? null,
    setItemSync: (key: string, value: string) => void items.set(key, value),
  }
  return {
    saved,
    read: (userId: string, choice: TrackingChoice) =>
      keepTrackingChoice(
        { store, save: () => saved.push(`${userId} ${choice}`) },
        userId,
        choice
      ),
  }
}

describe('keeping the tracking choice', () => {
  it('saves the choice once, and again only when the Athlete changes it', () => {
    const { saved, read } = phone()

    read('user_a', 'undetermined')
    read('user_a', 'undetermined')
    read('user_a', 'denied')
    read('user_a', 'denied')
    read('user_a', 'granted')

    expect(saved).toEqual([
      'user_a undetermined',
      'user_a denied',
      'user_a granted',
    ])
  })

  it('saves it for each person who signs in on the phone', () => {
    const { saved, read } = phone()

    read('user_a', 'denied')
    read('user_b', 'denied')

    expect(saved).toEqual(['user_a denied', 'user_b denied'])
  })
})
