import { describe, expect, it } from 'vitest'

import { noteFor, purchaseFailure } from './outcome'

describe('a purchase that ended in an error', () => {
  it.each([
    ['a store problem, which Apple also gives for one it took', '2'],
    ['no signal, which can go after Apple took it', '10'],
    ['a receipt RevenueCat did not take', '16'],
    ['one nobody knows', '99'],
  ])('is never said not to have been bought after %s', (_, code) => {
    expect(purchaseFailure({ code })).toBe('unclear')
  })

  it('is said not to have gone through when Apple does not allow it', () => {
    const notAllowed = purchaseFailure({ code: '3' })
    expect(noteFor(notAllowed, true)?.title).toContain('did not go through')
  })

  it('says nothing when the Athlete cancelled it', () => {
    expect(noteFor(purchaseFailure({ code: '1' }), true)).toBeUndefined()
  })
})
