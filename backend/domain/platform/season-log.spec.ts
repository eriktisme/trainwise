import { describe, expect, it } from 'vitest'

import { stoppedAddressesOf } from './season-log'

describe("Brevo's webhook", () => {
  it('names every address that unsubscribed, complained or bounced, alone or batched, and ignores every other event', () => {
    expect(
      stoppedAddressesOf({
        event: 'unsubscribe',
        email: 'Runner@Example.com',
        list_id: [7],
      })
    ).toEqual(['runner@example.com'])
    expect(
      stoppedAddressesOf([
        { event: 'spam', email: 'a@example.com' },
        { event: 'hard_bounce', email: 'b@example.com' },
        { event: 'opened', email: 'c@example.com' },
        { event: 'contact_deleted', email: 'a@example.com' },
      ])
    ).toEqual(['a@example.com', 'b@example.com'])
  })

  it('refuses a body Brevo would not send', () => {
    expect(stoppedAddressesOf({ event: 'unsubscribe' })).toBeUndefined()
    expect(stoppedAddressesOf('unsubscribe')).toBeUndefined()
  })
})
