import { describe, expect, it } from 'vitest'

import { COACH_MODEL, costOf, mostOf } from './spend'

const usage = {
  input_tokens: 1000,
  output_tokens: 100,
  cache_read_input_tokens: 800,
  cache_creation_input_tokens: 300,
  cache_creation: { ephemeral_1h_input_tokens: 200 },
}

describe('what a call to the model costs', () => {
  it('counts an hour-long cache write at twice the input price', () => {
    // 1000 × 4 + 100 × 20 + 800 × 0.2 + 100 × 5 + 200 × 8
    expect(costOf({ model: COACH_MODEL, usage })).toBe(8260)
  })

  it('counts a call sent in a batch at half of every price', () => {
    expect(costOf({ model: COACH_MODEL, usage, batch: true })).toBe(4130)
  })

  it('holds a batched call at batch prices, its prompt written to the hour-long cache', () => {
    // 16,000 × 10 written, and 4,000 characters as 1,000 tokens × 4 to the hour-long cache.
    expect(mostOf(16_000, 4000, true)).toBe(164_000)
  })
})
