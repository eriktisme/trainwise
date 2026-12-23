import { describe, expect, it } from 'vitest'

import { type BuildBackChange, buildBackGradually } from './build-back'
import { checkChange } from './check'
import { codesOf, input as example, weeksOf } from './examples'
import { SCENARIOS } from './golden/scenarios'
import { optionsFor } from './options'
import type { SeasonPlan, Workout } from './plan'
import { planSeason } from './plan-season'

// Time-crunched restarts from little, so its second Week is the busiest yet and the third ramps from it.
const input = SCENARIOS['time-crunched'] as (typeof SCENARIOS)[string]
const plan = planSeason(input)

const loadOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.trainingLoad)

const applied = (
  base: SeasonPlan,
  changes: readonly BuildBackChange[]
): SeasonPlan => ({
  ...base,
  phases: base.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => {
      const mine = changes.filter(({ from }) => week.workouts.includes(from))
      return mine.length === 0
        ? week
        : {
            ...week,
            workouts: week.workouts.map(
              (w) => mine.find(({ from }) => from === w)?.to ?? w
            ),
            trainingLoad: mine.reduce(
              (sum, { from, to }) => sum + loadOf(to) - loadOf(from),
              week.trainingLoad
            ),
          }
    }),
  })),
})

// The second Week's hard ride made easy, which takes load away from the busiest Week yet.
const easeHard = (): BuildBackChange => {
  const week = plan.phases.flatMap((phase) => phase.weeks)[1]
  const hard = week?.workouts.find((w) => w.kind === 'hard')
  if (hard === undefined) throw new Error('The second Week has no hard ride.')
  const option = optionsFor(input, plan, hard, '2027-01-10').find(
    ({ kind }) => kind === 'ease'
  )
  const to = option?.changes[0]?.to
  if (to === undefined) throw new Error('The hard ride has no easier option.')
  return { from: hard, to }
}

describe('building back gradually', () => {
  it('trims the next Week under its new ceiling once a change takes load away, so the change keeps every rule', () => {
    const after = applied(plan, [easeHard()])

    const trims = buildBackGradually(input, plan, after)

    expect(codesOf(checkChange(input, plan, after))).toEqual(['load-limit'])
    expect(trims).not.toEqual([])
    expect(trims.filter(({ from }) => from.date <= '2027-01-17')).toEqual([])
    expect(codesOf(trims[0]?.to.reasons ?? [])).toContain('builds-back')
    expect(checkChange(input, plan, applied(after, trims))).toEqual([])
  })

  it('trims the Workouts a change left alone in a Week it touched, never the ones it set', () => {
    // No history, so the first Week sets the ceiling, as after a severe pain report.
    const fresh = example({ recentActivities: [] })
    const base = planSeason(fresh)
    const [first, second] = weeksOf(base)
    if (first === undefined || second === undefined)
      throw new Error('The plan has no two Weeks.')
    const gone = first.workouts.filter(({ date }) => date > '2027-01-05')
    const tuesday = second.workouts.find(({ date }) => date === '2027-01-12')
    if (tuesday === undefined) throw new Error('No Tuesday run.')
    const moved = { ...tuesday, date: '2027-01-13' }
    const after: SeasonPlan = {
      ...base,
      phases: base.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) =>
          week === first
            ? {
                ...week,
                workouts: week.workouts.filter((w) => !gone.includes(w)),
                trainingLoad:
                  week.trainingLoad -
                  gone.reduce((sum, w) => sum + loadOf(w), 0),
              }
            : week === second
              ? {
                  ...week,
                  workouts: week.workouts.map((w) =>
                    w === tuesday ? moved : w
                  ),
                }
              : week
        ),
      })),
    }

    const trims = buildBackGradually(fresh, base, after)

    expect(codesOf(checkChange(fresh, base, after))).toContain('load-limit')
    expect(trims.some(({ from }) => from.date < '2027-01-18')).toBe(true)
    expect(trims.some(({ from }) => from === moved)).toBe(false)
    expect(checkChange(fresh, base, applied(after, trims))).toEqual([])
  })

  it('trims the same Workout of two alike whatever order its Week holds them in', () => {
    // No history, so the first Week sets the ceiling; the long run changed leaves two alike easy runs to trim.
    const fresh = example({ recentActivities: [] })
    const base = planSeason(fresh)
    const [first, second] = weeksOf(base)
    const long = second?.workouts.find(({ kind }) => kind === 'long')
    if (first === undefined || second === undefined || long === undefined)
      throw new Error('The plan has no two Weeks with a long run.')
    const gone = first.workouts.filter(({ date }) => date > '2027-01-05')
    // A little lighter and a day earlier, so one of the two runs alike is enough to trim.
    const shorter = {
      ...long,
      date: '2027-01-16',
      trainingLoad: loadOf(long) - 4,
    }
    const madeWith = (order: (ws: Workout[]) => Workout[]): SeasonPlan => ({
      ...base,
      phases: base.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) =>
          week === first
            ? {
                ...week,
                workouts: week.workouts.filter((w) => !gone.includes(w)),
                trainingLoad:
                  week.trainingLoad -
                  gone.reduce((sum, w) => sum + loadOf(w), 0),
              }
            : week === second
              ? {
                  ...week,
                  workouts: order(
                    week.workouts.map((w) => (w === long ? shorter : w))
                  ),
                  trainingLoad:
                    week.trainingLoad - loadOf(long) + loadOf(shorter),
                }
              : week
        ),
      })),
    })
    const trimmed = (made: SeasonPlan) =>
      buildBackGradually(fresh, base, made)
        .map(({ from, to }) => `${from.date} ${loadOf(to)}`)
        .toSorted()

    expect(
      trimmed(madeWith((ws) => ws)).filter((t) => t < '2027-01-18')
    ).toHaveLength(1)
    expect(trimmed(madeWith((ws) => ws.toReversed()))).toEqual(
      trimmed(madeWith((ws) => ws))
    )
  })
})
