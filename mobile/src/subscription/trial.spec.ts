import { expect, it } from 'vitest'

import { thisMinute, trialDays } from './trial'

it('names the days of a trial the clocks change in, counted from the time it starts', () => {
  const now = thisMinute(new Date('2027-10-20T12:00:30+02:00'))
  expect(trialDays(now)).toEqual({
    remindOn: '31 October',
    cancelBy: '1 November',
    endsOn: '3 November',
    yearLaterOn: '3 November 2028',
  })
})
