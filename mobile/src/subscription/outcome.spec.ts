import { describe, expect, it } from 'vitest'

import { noteFor, purchaseFailure } from './outcome'

describe('a purchase that ended in an error', () => {
  it('is said not to have gone through only when Apple did not take it', () => {
    const storeProblem = purchaseFailure({ code: '2' })
    expect(noteFor(storeProblem, true)?.title).toContain('did not go through')
    const receiptNotTaken = purchaseFailure({ code: '16' })
    expect(receiptNotTaken).toBe('bought')
  })

  it('says nothing when the Athlete cancelled it', () => {
    expect(noteFor(purchaseFailure({ code: '1' }), true)).toBeUndefined()
  })
})
