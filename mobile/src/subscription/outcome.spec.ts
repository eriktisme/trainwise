import { describe, expect, it } from 'vitest'

import {
  checked,
  mayBuy,
  noteFor,
  openedAgain,
  purchaseFailure,
} from './outcome'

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

  it('is found by Check again when Apple took it and only the answer failed', () => {
    const after = purchaseFailure({ code: '16' })
    expect(mayBuy(after)).toBe(false)
    expect(checked('bought', true)).toBe('bought')
  })

  it('may be made again once neither the store nor TrainWise knows of one', () => {
    const after = purchaseFailure({ code: '2' })
    expect(mayBuy(after)).toBe(false)
    expect(mayBuy(checked('nothing to restore', true))).toBe(true)
  })

  it.each([
    ['TrainWise did not answer', 'nothing to restore', false],
    ['the store did not answer', 'offline', true],
    ['TrainWise could not be reached to ask', 'unreachable', true],
  ] as const)('may not be made again while %s', (_, store, answered) => {
    expect(mayBuy(checked(store, answered))).toBe(false)
  })

  it('says nothing when the Athlete cancelled it', () => {
    expect(noteFor(purchaseFailure({ code: '1' }), true)).toBeUndefined()
  })
})

it.each(['failed', 'offline', 'unreachable'] as const)(
  'leaves an unclear visit to the App Store unclear when opening it again ends as %s',
  (next) => {
    expect(openedAgain('unclear', next)).toBe('unclear')
    expect(openedAgain(undefined, next)).toBe(next)
  }
)
