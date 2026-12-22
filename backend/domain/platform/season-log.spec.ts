import { describe, expect, it } from 'vitest'

import { seasonLogChangesOf } from './season-log'

describe("Brevo's webhook", () => {
  it('keeps an address added to the season log list, which only its double opt-in link does, and ignores other lists', () => {
    expect(
      seasonLogChangesOf(
        { event: 'list_addition', email: 'Runner@Example.com', list_id: [7] },
        '7'
      )
    ).toEqual([{ email: 'runner@example.com', change: 'confirmed' }])
    expect(
      seasonLogChangesOf(
        { event: 'list_addition', email: 'runner@example.com', list_id: [3] },
        '7'
      )
    ).toEqual([])
  })

  it('stops every address that unsubscribed, complained or bounced, alone or batched, in order, and ignores other events', () => {
    expect(
      seasonLogChangesOf(
        [
          { event: 'list_addition', email: 'a@example.com', list_id: [7] },
          { event: 'unsubscribe', email: 'a@example.com', list_id: [7] },
          { event: 'spam', email: 'b@example.com' },
          { event: 'hard_bounce', email: 'c@example.com' },
          { event: 'opened', email: 'd@example.com' },
        ],
        '7'
      )
    ).toEqual([
      { email: 'a@example.com', change: 'confirmed' },
      { email: 'a@example.com', change: 'stopped' },
      { email: 'b@example.com', change: 'stopped' },
      { email: 'c@example.com', change: 'stopped' },
    ])
  })

  it('refuses a body Brevo would not send', () => {
    expect(seasonLogChangesOf({ event: 'unsubscribe' }, '7')).toBeUndefined()
    expect(seasonLogChangesOf('unsubscribe', '7')).toBeUndefined()
  })
})
