import { WELLNESS_BATCH_LIMIT } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { type PhoneWellnessValue, recordWellness } from './record-wellness'

const kept: PhoneWellnessValue[] = []
const store = {
  keep: async (_: string, values: readonly PhoneWellnessValue[]) => {
    kept.push(...values)
  },
}

describe('recording Wellness from the phone', () => {
  it('refuses a batch larger than the contract allows, keeping none of it', async () => {
    const values = Array.from({ length: WELLNESS_BATCH_LIMIT + 1 }, (_, i) => ({
      day: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
      measure: 'resting heart rate' as const,
      value: 50,
    }))

    expect(
      await recordWellness(store, { provider: 'apple health', values })
    ).toMatchObject({ status: 'refused', reason: 'too much wellness' })
    expect(kept).toEqual([])
  })
})
