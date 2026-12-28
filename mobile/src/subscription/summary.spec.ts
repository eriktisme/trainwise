import { describe, expect, it } from 'vitest'

import type { EntitlementRow } from './entitlement'
import * as summary from './summary'

// The dates' spaces never break a line, which these read past.
const plain = <T>(words: T): T =>
  words === undefined
    ? words
    : JSON.parse(JSON.stringify(words).replaceAll('\u00a0', ' '))
const summaryOf = (...given: Parameters<typeof summary.summaryOf>) =>
  plain(summary.summaryOf(...given))
const stillBilled = (...given: Parameters<typeof summary.stillBilled>) =>
  plain(summary.stillBilled(...given))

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
      headline: 'Yearly, next payment on 12 May 2028',
      inStore: 'manage or refund',
    })
    expect(summaryOf(held({ billing: null }), TODAY)?.headline).toBe(
      'Next payment on 12 May 2028'
    )
  })

  it('names the last day to cancel a trial without paying, offers no refund, and stops naming it once it has passed', () => {
    const said = summaryOf(trial, TODAY)
    expect(said).toMatchObject({
      row: 'Free until 17 November',
      inStore: 'manage',
    })
    expect(said?.explanation).toContain('Cancel by 15 November')
    expect(summaryOf(trial, new Date(2027, 10, 15))?.explanation).toContain(
      'Cancel by 15 November'
    )
    expect(summaryOf(trial, new Date(2027, 10, 16))?.explanation).not.toContain(
      'Cancel'
    )
  })

  it('never says a subscription that does not renew will, nor that the Athlete cancelled it, which TrainWise does not know', () => {
    const said = summaryOf(held({ renews: false }), TODAY)
    expect(said?.row).toBe('Open until 12 May 2028')
    expect(said?.explanation).not.toContain('cancelled')
  })

  it('sends a failed payment to the store it was bought in', () => {
    const said = summaryOf(
      held({ kind: 'grace period', store: 'play store', renews: false }),
      TODAY
    )
    expect(said?.step).toBe('update payment')
    expect(said?.caution).toContain('Google Play')
  })

  it('offers no store for time TrainWise gave', () => {
    const said = summaryOf(
      held({ kind: 'granted', store: null, billing: null, renews: false }),
      TODAY
    )
    expect(said?.row).toBe('Free until 12 May 2028')
    expect(said?.step).toBeUndefined()
  })

  it('offers to subscribe again from the minute it ended, also when the phone has not heard since, and the store, where a failed payment is settled', () => {
    const over = { endsAt: new Date(2027, 10, 5, 9), renews: false }
    for (const row of [held({ ...over, active: false }), held(over)])
      expect(summaryOf(row, new Date(2027, 10, 5, 9))).toMatchObject({
        row: 'Ended on 5 November',
        step: 'subscribe again',
        inStore: 'manage',
        restores: true,
      })
    expect(summaryOf(held(over), new Date(2027, 10, 5, 8))?.row).toBe(
      'Open until 5 November'
    )
  })

  it('offers the trial once free time from TrainWise ended, also when the phone has not heard since', () => {
    const given = held({
      kind: 'granted',
      endsAt: new Date(2027, 10, 3),
      store: null,
      billing: null,
      renews: false,
      hadTrial: false,
    })
    for (const row of [given, { ...given, active: false, kind: null }])
      expect(summaryOf(row, TODAY)).toMatchObject({
        row: 'Your free time has ended',
        headline: 'Your free time ended on 3 November',
        step: 'try free',
        restores: true,
      })
    expect(summaryOf({ ...given, hadTrial: true }, TODAY)?.step).toBe(
      'subscribe'
    )
  })

  it('does not say one ended that renews, or whose payment the store was trying, while the phone has not heard since', () => {
    expect(summaryOf(held({ endsAt: new Date(2027, 10, 3) }), TODAY)?.row).toBe(
      'Was due to renew on 3 November'
    )
    const said = summaryOf(
      held({
        kind: 'grace period',
        renews: false,
        endsAt: new Date(2027, 10, 3),
      }),
      TODAY
    )
    expect(said?.row).toBe('Was open until 3 November')
    expect(said?.step).toBeUndefined()
  })

  it('offers no purchase before the first Season Plan', () => {
    const said = summaryOf(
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
    expect(said?.headline).toBe('Not started yet')
    expect(said?.step).toBeUndefined()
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

  it('says that the first payment may already have been taken from a day before the trial ends', () => {
    const before = stillBilled(trial, new Date(2027, 10, 16, 9))
    const since = stillBilled(trial, new Date(2027, 10, 16, 10))
    expect(before?.message).toContain('You start paying')
    expect(since?.message).toContain('may already have been taken')
    expect(summaryOf(trial, new Date(2027, 10, 16, 10))?.explanation).toContain(
      'may already have been taken'
    )
  })

  it('says of one that ended only what the store can still do', () => {
    const over = held({ active: false, kind: null, renews: false })
    expect(stillBilled(over, TODAY)?.message).toBe(
      'If you did not cancel it in the App Store, it can still bill you.'
    )
  })

  it('says nothing of one that does not renew, of free time, or with no subscription', () => {
    expect(stillBilled(held({ renews: false }), TODAY)).toBeUndefined()
    const free = { kind: null, store: null, renews: false } as const
    expect(stillBilled(held({ ...free, active: false }), TODAY)).toBeUndefined()
    expect(stillBilled(undefined, TODAY)).toBeUndefined()
  })
})
