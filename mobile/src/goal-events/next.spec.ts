import { describe, expect, it } from 'vitest'

import { countdown, nextGoalEvent } from './next'

const TODAY = '2026-12-17'

describe('the next Goal Event on the Plan tab', () => {
  it('is the soonest one not yet passed, with how far off it is and its day', () => {
    expect(
      nextGoalEvent(
        [
          { name: 'Autumn half', date: '2027-10-03' },
          { name: 'Last year', date: '2026-12-06' },
          { name: 'Rotterdam Marathon', date: '2027-04-11' },
        ],
        TODAY
      )
    ).toMatchObject({
      event: { name: 'Rotterdam Marathon' },
      when: '16 weeks · Sunday 11 April',
    })
  })

  it('names the year only a year or more ahead', () => {
    expect(
      nextGoalEvent([{ name: 'Far off', date: '2028-02-13' }], TODAY)?.when
    ).toBe('14 months · Sunday 13 February 2028')
  })

  it('is not there once every Goal Event has passed', () => {
    expect(
      nextGoalEvent([{ name: 'Last year', date: '2026-12-06' }], TODAY)
    ).toBeUndefined()
  })

  it('counts the days to go in Race Week, and weeks or months further off', () => {
    expect(countdown(TODAY, TODAY)).toBe('Today')
    expect(countdown('2026-12-18', TODAY)).toBe('Tomorrow')
    expect(countdown('2026-12-21', TODAY)).toBe('4 days to go')
    expect(countdown('2026-12-24', TODAY)).toBe('7 days to go')
    expect(countdown('2026-12-26', TODAY)).toBe('9 days')
    expect(countdown('2027-12-16', TODAY)).toBe('52 weeks')
    expect(countdown('2027-12-17', TODAY)).toBe('12 months')
    expect(countdown('2028-02-17', TODAY)).toBe('14 months')
  })
})
