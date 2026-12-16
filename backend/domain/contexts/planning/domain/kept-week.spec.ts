import { describe, expect, it } from 'vitest'

import { lastSundayClosed } from './kept-week'

describe('when a Week closes', () => {
  it('closes at 04:00 on the Monday after it where the Athlete is, so a late Sunday sync still counts', () => {
    // 2027-03-14 is a Sunday; Amsterdam is UTC+1 then.
    expect([
      lastSundayClosed(new Date('2027-03-15T02:59:00Z'), 'Europe/Amsterdam'),
      lastSundayClosed(new Date('2027-03-15T03:00:00Z'), 'Europe/Amsterdam'),
    ]).toEqual(['2027-03-07', '2027-03-14'])
  })

  it('closes only once its Sunday has ended everywhere when the phone sent no time zone', () => {
    expect([
      lastSundayClosed(new Date('2027-03-15T15:59:00Z'), null),
      lastSundayClosed(new Date('2027-03-15T16:00:00Z'), null),
    ]).toEqual(['2027-03-07', '2027-03-14'])
  })
})
