import { describe, expect, it } from 'vitest'

import {
  condition,
  factorsShown,
  goalEventShown,
  historyShown,
  paceBand,
  plannedLoad,
  raceClockOf,
  raceRange,
  shownDay,
  workoutShown,
  workoutStatus,
} from './display'

describe('what the Coach is given to quote', () => {
  it('words a pace as the app does, in plain spaces a model writes back as they are', () => {
    expect(paceBand({ low: 269, high: 277 }).display).toBe('4:29–4:37 /km')
  })

  it('says what Fitness does to the time on the day as a change, never a signed share', () => {
    const change = (move: number) =>
      factorsShown([
        { code: 'fitness', params: { today: 26.4, onTheDay: 24.9, move } },
      ])[0]?.params
    expect(change(-0.006)).toEqual({
      today: 26.4,
      onTheDay: 24.9,
      change: '0.6% slower',
    })
    expect(change(0.012)?.change).toBe('1.2% faster')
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

  it('words a strength session’s holds and rests in seconds, as the app does', () => {
    const shown = workoutShown(
      {
        date: '2026-12-15',
        reasons: [],
        kind: 'strength',
        sport: 'strength',
        template: 'strength-bodyweight',
        minutes: 30,
        trainingLoad: 20,
        exercises: [
          {
            exercise: 'side-plank',
            name: 'Side plank',
            sets: [{ reps: null, seconds: 40 }],
            eachSide: true,
            restSeconds: 90,
            weight: null,
          },
          {
            exercise: 'push-up',
            name: 'Push-up',
            sets: [{ reps: 10, seconds: null }],
            eachSide: false,
            restSeconds: 180,
            weight: null,
          },
        ],
      },
      '2026-12-14'
    )

    expect(shown).toMatchObject({
      exercises: [
        { sets: [{ hold: { display: '40 s' } }], rest: { display: '90 s' } },
        { rest: { display: '3 min' } },
      ],
    })
  })

  it('writes a Forecast’s history in a clock of its own, and a planned load with no comma, as the app does', () => {
    const week = (weekOf: string, fastest: number, slowest: number) => ({
      weekOf,
      confidence: 'medium',
      onTheDay: {
        fastestSeconds: fastest,
        likelySeconds: fastest,
        slowestSeconds: slowest,
      },
    })
    // A week over the hour before the last one shown still sets the clock.
    const [shown, ...rest] = historyShown(
      [week('2026-11-30', 5280, 5640), week('2026-12-07', 2400, 2700)],
      '2026-12-14',
      1
    )

    expect(rest).toEqual([])
    expect(shown?.onTheDay?.display).toBe('0 h 40 to 0 h 45')
    expect(plannedLoad(1037).display).toBe('1037')
  })

  it('tells a past Workout with no Activity apart from one still to come, until TrainWise marks it missed', () => {
    const neither = { done: false, missed: false }

    expect(workoutStatus(neither, '2026-12-13', '2026-12-14')).toBe(
      'no-activity'
    )
    expect(workoutStatus(neither, '2026-12-14', '2026-12-14')).toBe('planned')
    expect(
      workoutStatus({ done: false, missed: true }, '2026-12-13', '2026-12-14')
    ).toBe('missed')
  })
})
