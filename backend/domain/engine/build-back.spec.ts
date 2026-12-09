import { describe, expect, it } from 'vitest'

import { type BuildBackChange, buildBackGradually } from './build-back'
import { checkChange } from './check'
import { codesOf } from './examples'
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
    expect(trims.map(({ from }) => from.date > '2027-01-17')).toEqual([true])
    expect(codesOf(trims[0]?.to.reasons ?? [])).toContain('builds-back')
    expect(checkChange(input, plan, applied(after, trims))).toEqual([])
  })
})
