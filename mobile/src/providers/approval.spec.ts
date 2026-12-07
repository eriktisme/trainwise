import { describe, expect, it } from 'vitest'

import { approvalOf } from './approval'

describe('what came back from Intervals.icu', () => {
  it('is an approval when it carries a code and the state', () => {
    expect(
      approvalOf({
        type: 'success',
        url: 'trainwise://connect-intervals?code=c0de&state=v1.a.b',
      })
    ).toEqual({ outcome: 'approved', code: 'c0de', state: 'v1.a.b' })
  })

  it('is cancelled when the Athlete closed the sheet', () => {
    expect(approvalOf({ type: 'cancel' })).toEqual({ outcome: 'cancelled' })
  })

  it('is declined when the Athlete did not approve', () => {
    expect(
      approvalOf({
        type: 'success',
        url: 'trainwise://connect-intervals?error=access_denied&state=v1.a.b',
      })
    ).toEqual({ outcome: 'declined' })
  })

  it('failed on any other error, or without a code', () => {
    expect(
      approvalOf({
        type: 'success',
        url: 'trainwise://connect-intervals?error=server_error&state=v1.a.b',
      })
    ).toEqual({ outcome: 'failed' })
    expect(
      approvalOf({ type: 'success', url: 'trainwise://connect-intervals' })
    ).toEqual({ outcome: 'failed' })
  })
})
