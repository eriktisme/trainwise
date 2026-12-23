import { describe, expect, it } from 'vitest'

import { easyDaysBack, previewOf, type TimeOffShape } from './preview'

const today = new Date(2027, 0, 10)

const injury: TimeOffShape = {
  type: 'injury',
  startsOn: '2027-03-03',
  endsOn: '2027-03-17',
  restriction: null,
  easeBack: false,
  stillPossible: [],
}

const lines = (timeOff: TimeOffShape) => previewOf(timeOff, today)

describe('what the plan will do with time off with Sports Still Possible', () => {
  const travel: TimeOffShape = {
    type: 'travel',
    startsOn: '2027-02-08',
    endsOn: '2027-02-12',
    restriction: null,
    easeBack: false,
    stillPossible: ['running'],
  }

  it('plans only those Sports, one session a day, leaves the others out and eases nothing back', () => {
    const said = previewOf(travel, today, ['running', 'cycling']).join(' ')

    expect(said).toContain('Only running, one session a day,')
    expect(said).toContain('Your rides are left out')
    expect(said).not.toContain('No training')
    expect(easyDaysBack(travel)).toBe(0)
  })

  it('keeps double days while only gear is out', () => {
    const said = previewOf({ ...travel, type: 'gear' }, today, ['running'])

    expect(said.join(' ')).not.toContain('one session a day')
  })
})

describe('what the plan will do with time off', () => {
  it('keeps running out and caps cycling at 45 minutes a day when running is ruled out', () => {
    const [limit] = lines({ ...injury, restriction: 'no-running' })

    expect(limit).toMatch(/^No running from 3 to 17 March\./)
    expect(limit).toMatch(/easy cycling/i)
    expect(limit).toMatch(/45 minutes a day/)
  })

  it('caps easy cycling at 45 minutes a day', () => {
    const [limit] = lines({ ...injury, restriction: 'easy-cycling-only' })

    expect(limit).toMatch(/easy cycling/)
    expect(limit).toMatch(/45 minutes a day/)
    expect(limit).not.toMatch(/running/)
  })

  it('allows easy running or cycling with no cap when only easy training is allowed', () => {
    const [limit] = lines({ ...injury, restriction: 'easy-only' })

    expect(limit).toMatch(/easy running or cycling/)
    expect(limit).not.toMatch(/minutes/)
  })

  it('rules out all training', () => {
    expect(lines({ ...injury, restriction: 'no-training' })[0]).toBe(
      'No training from 3 to 17 March.'
    )
  })

  it('plans nothing until the Athlete is cleared, whatever it allows', () => {
    expect(
      lines({ ...injury, endsOn: null, restriction: 'easy-only' })[0]
    ).toBe("No training from 3 March until you're cleared.")
  })

  it.each(['holiday', 'travel', 'busy'] as const)(
    'plans nothing during %s',
    (type) => {
      expect(lines({ ...injury, type })[0]).toBe(
        'No training from 3 to 17 March.'
      )
    }
  )

  it('never makes up what was missed', () => {
    expect(lines(injury)).toContain('Nothing you miss is made up afterwards.')
  })

  it('says how many days back are easy', () => {
    expect(lines(injury)).toContain('Your first 30 days back are easy.')
  })
})

const days = (from: string, to: string) => ({
  startsOn: from,
  endsOn: to,
  restriction: null,
})

describe('the easy days back', () => {
  it.each([
    ['an injury of 15 days', { ...injury }, 30],
    ['one until cleared', { ...injury, endsOn: null }, 7],
    [
      'a surgery of 16 days',
      { type: 'surgery', easeBack: false, ...days('2027-04-05', '2027-04-20') },
      32,
    ],
    [
      'a surgery of 5 weeks',
      { type: 'surgery', easeBack: false, ...days('2027-04-05', '2027-05-09') },
      7,
    ],
    [
      'a holiday of a week',
      { type: 'holiday', easeBack: false, ...days('2027-04-05', '2027-04-11') },
      8,
    ],
    [
      'a holiday of 3 days',
      {
        type: 'holiday',
        easeBack: false,
        ...days('2027-04-05', '2027-04-07'),
      },
      3,
    ],
    [
      'travel of 2 days',
      {
        type: 'travel',
        easeBack: false,
        ...days('2027-04-05', '2027-04-06'),
      },
      0,
    ],
    [
      'a busy period of 3 days, eased back in',
      { type: 'busy', easeBack: true, ...days('2027-04-05', '2027-04-07') },
      3,
    ],
    [
      'a busy period of 2 days, eased back in',
      { type: 'busy', easeBack: true, ...days('2027-04-05', '2027-04-06') },
      0,
    ],
    [
      'a busy period of a week, not eased back in',
      { type: 'busy', easeBack: false, ...days('2027-04-05', '2027-04-11') },
      0,
    ],
    [
      'a holiday across the clocks going forward',
      {
        type: 'holiday',
        easeBack: false,
        ...days('2027-03-27', '2027-03-29'),
      },
      3,
    ],
  ] as const)('after %s', (_, timeOff, expected) => {
    expect(easyDaysBack({ stillPossible: [], ...timeOff })).toBe(expected)
  })
})
