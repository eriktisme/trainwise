import { describe, expect, it } from 'vitest'

import { forecastGoalEvent } from './forecast'
import { goldenForecastInputs } from './golden/forecasts'
import type { ForecastInput, JudgedWeek } from './inputs'

// `rising`, the Synthetic Athlete who gets faster all season, at its first checkpoint, with its half marathon 31 weeks away.
const rising = (): ForecastInput => {
  const input = goldenForecastInputs().find(
    ({ today, goalEvent }) =>
      today === '2026-08-24' && goalEvent.name === 'Half marathon'
  )
  if (input === undefined) throw new Error('No golden half marathon.')
  return input
}

const weeksBefore = (today: string, count: number, kept = true): JudgedWeek[] =>
  Array.from({ length: count }, (_, i) => ({
    weekOf: new Date(Date.parse(today) - (count - i) * 7 * 86_400_000)
      .toISOString()
      .slice(0, 10),
    kept,
  }))

// Three Weeks of the plan behind them, and every run's heart rate drifting this share over its second half.
const judged = (input: ForecastInput, drift: number) =>
  forecastGoalEvent({
    ...input,
    judgedWeeks: weeksBefore(input.today, 3),
    activities: input.activities.map((activity) => ({
      ...activity,
      heartRateDrift: drift,
    })),
  }).judgement

describe('judging what helps a Goal Event and what holds it back', () => {
  it('gives an Athlete whose long runs are short the long run as its Limiter, with the plan’s long run that would help', () => {
    const input = rising()
    // No run longer than an hour, where the half marathon needs about 70 minutes.
    const short = {
      ...input,
      activities: input.activities.map((activity) => ({
        ...activity,
        durationSeconds: Math.min(activity.durationSeconds, 3600),
      })),
    }

    const judgement = judged(short, 0.03)

    expect(judgement).toMatchObject({
      kind: 'judged',
      limiter: {
        code: 'long-session',
        params: { longestMinutes: 60, neededMinutes: 70 },
      },
      help: { code: 'plan-reaches' },
    })
  })

  it('gives an Athlete whose heart rate drifts more than 5% over their long runs durability as its Limiter', () => {
    const steady = judged(rising(), 0.03)
    const drifting = judged(rising(), 0.08)

    expect(steady).toMatchObject({ kind: 'judged', limiter: null })
    expect(drifting).toMatchObject({
      kind: 'judged',
      limiter: { code: 'durability', params: { drift: 0.08, sessions: 4 } },
      help: { code: 'next-long-session' },
    })
  })

  it('says what a new Athlete still waits for and how far along they are, rather than guessing', () => {
    const input = rising()

    const judgement = forecastGoalEvent({
      ...input,
      judgedWeeks: weeksBefore(input.today, 1),
    }).judgement

    expect(judgement).toEqual({
      kind: 'waiting',
      params: {
        sport: 'running',
        weeks: 1,
        weeksNeeded: 3,
        heartRate: 0,
        range: 1,
      },
    })
  })
})
