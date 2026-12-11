import { beforeAll, describe, expect, it } from 'vitest'

import { ROSTER, syntheticAthlete, type SyntheticAthlete } from '../roster'
import { POLICIES } from './policy'
import { renderSeason } from './report'
import { fastForward, type Simulation } from './run'

const WEEKS = 24

const CHANGED = new Set([
  'eased-for-readiness',
  'shortened-for-readiness',
  'swapped-for-readiness',
  'rescheduled',
])

const seasons = new Map<
  SyntheticAthlete['key'],
  { readonly run: Simulation; readonly ms: number }
>()

beforeAll(async () => {
  for (const athlete of ROSTER) {
    const started = performance.now()
    const run = await fastForward(athlete, { seed: '1', weeks: WEEKS })
    seasons.set(athlete.key, { run, ms: performance.now() - started })
  }
}, 120_000)

const seasonOf = (key: SyntheticAthlete['key']) => {
  const season = seasons.get(key)
  if (season === undefined) throw new Error(`No season for ${key}.`)
  return season
}

describe('a fast-forwarded season', () => {
  it.each(ROSTER.map(({ key }) => key))(
    'takes %s through 24 weeks to their first Goal Event in under 10 seconds',
    (key) => {
      const { run, ms } = seasonOf(key)
      const first = run.goalEvents.toSorted((a, b) =>
        a.date.localeCompare(b.date)
      )[0]

      expect(ms).toBeLessThan(10_000)
      expect(
        run.observations.some(
          (each) =>
            each.kind === 'workout' &&
            each.workout.kind === 'goal-event' &&
            each.workout.goalEventId === first?.id &&
            each.day === first.date
        )
      ).toBe(true)
    }
  )

  it.each(ROSTER.map(({ key }) => key))(
    'answers what %s missed or how they woke, so the plan follows what they did',
    (key) => {
      const { observations } = seasonOf(key).run

      expect(
        observations.filter(
          (each) =>
            each.kind === 'skipped' ||
            (each.kind === 'answer' && each.outcome === 'accepted')
        ).length
      ).toBeGreaterThan(0)
    }
  )

  it.each(ROSTER.map(({ key }) => key))(
    'never marks missed a Workout %s did, on their own day in their own time zone',
    (key) => {
      const { observations } = seasonOf(key).run
      const done = new Set(
        observations.flatMap((each) =>
          each.kind === 'workout' && each.done !== null ? [each.workoutId] : []
        )
      )
      const missed = observations.flatMap((each) =>
        each.kind === 'missed' && each.missed ? [each.workoutId] : []
      )

      expect(missed.filter((each) => done.has(each))).toEqual([])
    }
  )

  it('gives the same report for the same seed, byte for byte, and another for another seed', async () => {
    const rising = syntheticAthlete('rising')
    const again = await fastForward(rising, { seed: '1', weeks: WEEKS })
    const other = await fastForward(rising, { seed: '2', weeks: WEEKS })

    expect(renderSeason(again)).toBe(renderSeason(seasonOf('rising').run))
    expect(renderSeason(other)).not.toBe(renderSeason(again))
  }, 30_000)

  it('changes no Workout when the policy declines every Proposal', async () => {
    const declining = await fastForward(syntheticAthlete('rising'), {
      seed: '1',
      weeks: WEEKS,
      policy: POLICIES['decline-all'],
    })
    // A Workout a Proposal changed says so in its reasons.
    const changed = ({ observations }: Simulation) =>
      observations.filter(
        (each) =>
          each.kind === 'workout' &&
          each.workout.reasons.some(({ code }) => CHANGED.has(code))
      ).length

    expect(changed(seasonOf('rising').run)).toBeGreaterThan(0)
    expect(changed(declining)).toBe(0)
  }, 30_000)
})
