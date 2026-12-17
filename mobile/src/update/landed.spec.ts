import { describe, expect, it } from 'vitest'

import { newlyDone } from './landed'

describe('newlyDone', () => {
  it('names only the Workouts the Update turned done', () => {
    expect(newlyDone(new Set(['run']), new Set(['run', 'ride']))).toEqual([
      'ride',
    ])
  })

  it('names none when the phone already held every one', () => {
    expect(newlyDone(new Set(['run']), new Set(['run']))).toEqual([])
  })
})
