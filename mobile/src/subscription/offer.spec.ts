import { expect, it } from 'vitest'

import { footerOf, redeemUrlOf, timelineOf } from './offer'

const YEARLY = { id: 'yearly', price: '€129.99' } as const
const NOW = new Date('2027-04-06T10:00:00+02:00')

it('says the first year at the offer, and the normal price from a year after it is paid', () => {
  expect(timelineOf(YEARLY, NOW, true, '€99.99').slice(2)).toEqual([
    { when: '20 April', what: '€99.99 for your first year' },
    { when: '20 April 2028', what: '€129.99 a year, renewed until you cancel' },
  ])
  expect(footerOf(YEARLY, true, NOW, '€99.99').terms).toContain('€99.99')
})

const waitlist = {
  offering: 'waitlist',
  offerCode: 'FIRST&YEAR',
  missedWaitlistOffer: false,
} as const

it("fills the waitlist's code in on the App Store's page", () => {
  const url = new URL(redeemUrlOf(waitlist, '123') ?? '')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    ctx: 'offercodes',
    id: '123',
    code: 'FIRST&YEAR',
  })
})

it('sells at the normal prices until there is a code, and never because the build misses its App Store ID', () => {
  expect(redeemUrlOf({ ...waitlist, offerCode: undefined }, '123')).toBe(
    undefined
  )
  expect(() => redeemUrlOf(waitlist, undefined)).toThrow('App Store ID')
})
