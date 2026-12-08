import { describe, expect, it } from 'vitest'

import { input } from './examples'
import type { SeasonPlan } from './plan'
import { planSeason } from './plan-season'
import { renderPlan } from './render'

describe('the plan as text', () => {
  it('names the Athlete’s own Zone where it has a name', () => {
    expect(renderPlan(planSeason(input()))).toContain('Z2 Endurance')
  })

  it('shows the exercises of a plan an engine before 1.3.0 stored as text', () => {
    const base = input()
    const plan = planSeason({
      ...base,
      availability: { ...base.availability, gymAccess: true },
    })
    const older: SeasonPlan = {
      ...plan,
      phases: plan.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((each) =>
            each.kind === 'strength'
              ? { ...each, exercises: ['back squat 3x6', 'plank 3x40s'] }
              : each
          ),
        })),
      })),
    }

    expect(renderPlan(older)).toContain('back squat 3x6, plank 3x40s')
  })
})
