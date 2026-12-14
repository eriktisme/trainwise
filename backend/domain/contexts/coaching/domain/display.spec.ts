import { describe, expect, it } from 'vitest'

import {
  condition,
  goalEventShown,
  paceBand,
  raceClockOf,
  raceRange,
  shownDay,
} from './display'

describe('what the Coach is given to quote', () => {
  it('words a pace as the app does, in plain spaces a model writes back as they are', () => {
    expect(paceBand({ low: 269, high: 277 }).display).toBe('4:29–4:37 /km')
  })

  it('writes Form with a plain minus', () => {
    expect(condition({ fitness: 40.4, fatigue: 52.6 }).form.display).toBe('-13')
  })

  it('names each day with its weekday, and its year only when it is not this one', () => {
    expect(shownDay('2026-12-15', '2026-12-14').display).toBe(
      'Tuesday 15 December'
    )
    expect(shownDay('2027-01-05', '2026-12-14').display).toBe(
      'Tuesday 5 January 2027'
    )
  })

  it('writes every time of a Forecast and its Targets in one clock, as the app does', () => {
    const clock = raceClockOf([2400, 2700, 2580])
    const event = goalEventShown(
      {
        id: '0193a5d0-0000-7000-8000-000000000003',
        name: '10 km race',
        date: '2027-04-11',
        sport: 'running',
        distanceMeters: 10_000,
        priority: 'A',
        minimumTarget: { kind: 'time', seconds: 2580 },
        stretchTarget: null,
      },
      '2026-12-14',
      clock
    )

    expect(
      raceRange(
        { fastestSeconds: 2400, likelySeconds: 2500, slowestSeconds: 2700 },
        clock
      )
    ).toMatchObject({ display: '40 to 45 min', likely: '42 min' })
    expect(event.minimumTarget).toMatchObject({ time: { display: '43 min' } })
  })
})
