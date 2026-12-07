import { describe, expect, it } from 'vitest'

import { screenState } from './screen-state'

const updatedAt = new Date(2026, 11, 7, 9, 30)

describe('screenState', () => {
  it('shows what the phone holds, even offline', () => {
    expect(screenState(true, { updatedAt, failure: 'offline' })).toBe('ready')
    expect(screenState(true, { updatedAt: null, failure: 'offline' })).toBe(
      'ready'
    )
  })

  it('is empty once an Update has arrived with nothing in it, signal or not', () => {
    expect(screenState(false, { updatedAt, failure: null })).toBe('empty')
    expect(screenState(false, { updatedAt, failure: 'offline' })).toBe('empty')
  })

  it('is offline when the first Update found no signal', () => {
    expect(screenState(false, { updatedAt: null, failure: 'offline' })).toBe(
      'offline'
    )
  })

  it('has failed when the first Update did for another reason', () => {
    expect(screenState(false, { updatedAt: null, failure: 'failed' })).toBe(
      'failed'
    )
  })

  it('is loading while the first Update runs', () => {
    expect(screenState(false, undefined)).toBe('loading')
    expect(screenState(false, { updatedAt: null, failure: null })).toBe(
      'loading'
    )
  })
})
