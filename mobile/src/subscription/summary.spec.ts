import { describe, expect, it } from 'vitest'

import type { EntitlementRow } from './entitlement'
import { stillBilled, summaryOf } from './summary'

const TODAY = new Date(2027, 10, 5)

const held = (given: Partial<EntitlementRow> = {}): EntitlementRow => ({
  id: 1,
  active: true,
  endsAt: new Date(2028, 4, 12, 10),
  kind: 'paid',
  store: 'app store',
  billing: 'yearly',
  renews: true,
  hadTrial: true,
  ...given,
})

const trial = held({ kind: 'trial', endsAt: new Date(2027, 10, 17, 10) })

describe('the Subscription screen', () => {
  it('leads with the plan and the day it renews, and leaves the plan out when TrainWise does not know it', () => {
    expect(summaryOf(held(), TODAY)).toMatchObject({
      row: 'Renews on 12 May 2028',
      headline: 'Yearly, renews on 12 May 2028',
      step: 'manage or refund',
    })
    expect(summaryOf(held({ billing: null }), TODAY)?.headline).toBe(
      'Renews on 12 May 2028'
    )
  })

  it('names the last day to cancel a trial without paying, offers no refund, and stops naming it once it has passed', () => {
    const summary = summaryOf(trial, TODAY)
    expect(summary).toMatchObject({
      row: 'Free until 17 November',
      step: 'manage',
    })
    expect(summary?.explanation).toContain('Cancel by 15 November')
    expect(summaryOf(trial, new Date(2027, 10, 15))?.explanation).toContain(
      'Cancel by 15 November'
    )
    expect(summaryOf(trial, new Date(2027, 10, 16))?.explanation).not.toContain(
      'Cancel'
    )
  })

  it('never says a cancelled subscription renews', () => {
    expect(summaryOf(held({ renews: false }), TODAY)?.row).toBe(
      'Open until 12 May 2028'
    )
  })

  it('sends a failed payment to the store it was bought in', () => {
    const summary = summaryOf(
      held({ kind: 'grace period', store: 'play store', renews: false }),
      TODAY
    )
    expect(summary?.step).toBe('update payment')
    expect(summary?.caution).toContain('Google Play')
  })

  it('offers no store for time TrainWise gave', () => {
    const summary = summaryOf(
      held({ kind: 'granted', store: null, billing: null, renews: false }),
      TODAY
    )
    expect(summary?.row).toBe('Free until 12 May 2028')
    expect(summary?.step).toBeUndefined()
  })

  it('offers to subscribe again once it ended, also when the phone has not heard since', () => {
    const over = { endsAt: new Date(2027, 10, 3), renews: false }
    for (const row of [held({ ...over, active: false }), held(over)])
      expect(summaryOf(row, TODAY)).toMatchObject({
        row: 'Ended on 3 November',
        step: 'subscribe',
        restores: true,
      })
  })

  it('does not say a renewing subscription ended while the phone has not heard of the renewal', () => {
    expect(summaryOf(held({ endsAt: new Date(2027, 10, 3) }), TODAY)?.row).toBe(
      'Was due to renew on 3 November'
    )
  })

  it('offers no purchase before the first Season Plan', () => {
    const summary = summaryOf(
      held({
        active: false,
        endsAt: null,
        kind: null,
        store: null,
        billing: null,
        renews: false,
        hadTrial: false,
      }),
      TODAY
    )
    expect(summary?.headline).toBe('Not started yet')
    expect(summary?.step).toBeUndefined()
  })
})

describe('leaving TrainWise', () => {
  it('warns while the store would still bill, a failed payment included', () => {
    expect(stillBilled(trial, TODAY)?.message).toContain('on 17 November')
    expect(stillBilled(held(), TODAY)).toBeDefined()
    expect(
      stillBilled(held({ kind: 'grace period', renews: false }), TODAY)
    ).toBeDefined()
  })

  it('says nothing once nothing more is billed', () => {
    for (const given of [{ renews: false }, { active: false, renews: false }])
      expect(stillBilled(held(given), TODAY)).toBeUndefined()
    expect(stillBilled(undefined, TODAY)).toBeUndefined()
  })
})
