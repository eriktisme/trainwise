import { describe, expect, it } from 'vitest'

import { SCENARIOS } from './golden/scenarios'
import type { Reason } from './plan'
import { planSeason } from './plan-season'
import {
  PHASE_REASONS,
  type ReasonMeaning,
  TRADE_OFF_REASONS,
  WEEK_REASONS,
  WORKOUT_REASONS,
} from './reasons'

// Each reason a plan carries, as `place code(param)`, that its place's table leaves out.
const undescribed = (
  place: string,
  meanings: Readonly<Record<string, ReasonMeaning>>,
  reasons: readonly Reason[]
): string[] =>
  reasons.flatMap(({ code, params }) => {
    const meaning = meanings[code]
    if (meaning === undefined) return [`${place} ${code}`]
    return Object.keys(params)
      .filter((param) => !meaning.params.includes(param))
      .map((param) => `${place} ${code}(${param})`)
  })

describe('what each reason means', () => {
  it.each(Object.entries(SCENARIOS))(
    'describes every reason the %s plan carries, with every param, where the Coach reads it',
    (_, input) => {
      const plan = planSeason(input)
      const missing = [
        ...undescribed('trade-off', TRADE_OFF_REASONS, plan.tradeOffs),
        ...plan.phases.flatMap((phase) => [
          ...undescribed('phase', PHASE_REASONS, phase.reasons),
          ...phase.weeks.flatMap((week) => [
            ...undescribed('week', WEEK_REASONS, week.reasons),
            ...week.workouts.flatMap((workout) =>
              undescribed('workout', WORKOUT_REASONS, workout.reasons)
            ),
          ]),
        ]),
      ]

      expect([...new Set(missing)]).toEqual([])
    }
  )
})
