import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  ENGINE_VERSION,
  planSeason,
  type ReasonCode,
  renderPlan,
} from '@/domain/engine'

import { renderCheckInSeasons } from './check-ins'
import { renderCloseGoalEvents } from './close-goal-events'
import fingerprints from './fingerprints.json'
import { renderForecasts } from './forecasts'
import { renderMissedSeason } from './missed'
import { renderOneDayFree } from './one-day-free'
import { renderPainCases } from './pain'
import { renderReadinessSeasons } from './readiness'
import { renderRedrafts } from './redraft'
import { SCENARIOS } from './scenarios'
import { renderThresholdCases } from './thresholds'
import { renderWhatIfs } from './what-ifs'

// A Goal Event's day is its own reason.
const DAY_CODES: ReadonlySet<ReasonCode> = new Set([
  'preferred-day',
  'double-day',
  'goal-event',
])

// What each Pain Report limits, the Proposal that eases it, each what-if a Scenario plans, how close Goal Events' Forecasts move with their Priority, each likely Threshold, how each Missed Workout is answered, each forecast, each day's Readiness and each Check-in asked, a Week with one day free and a season drafted again mid-way are decisions too.
const rendered = [
  ...Object.entries(SCENARIOS).map(
    ([key, scenario]) => [key, renderPlan(planSeason(scenario))] as const
  ),
  ['pain', renderPainCases()] as const,
  ['thresholds', renderThresholdCases()] as const,
  ['missed', renderMissedSeason()] as const,
  ['forecasts', renderForecasts()] as const,
  ['readiness', renderReadinessSeasons()] as const,
  ['check-ins', renderCheckInSeasons()] as const,
  ['what-ifs', renderWhatIfs()] as const,
  ['close-goal-events', renderCloseGoalEvents()] as const,
  ['one-day-free', renderOneDayFree()] as const,
  ['redrafts', renderRedrafts()] as const,
]

/*
 * A changed decision fails here until a reviewer approves it: run the specs
 * with -u, read the diff of the plan files, and bump ENGINE_VERSION.
 */
describe('the golden scenarios', () => {
  it.each(rendered)('plans the %s season as approved', async (key, plan) => {
    await expect(plan).toMatchFileSnapshot(`./plans/${key}.txt`)
  })

  it.each(Object.entries(SCENARIOS))(
    'says what each Workout of the %s season trains and why on its day',
    (_, scenario) => {
      const unexplained = planSeason(scenario)
        .phases.flatMap((phase) => phase.weeks)
        .flatMap((week) => week.workouts)
        .filter(({ reasons }) => {
          const codes = reasons.map(({ code }) => code)
          return (
            !codes.includes('purpose') ||
            !codes.some((code) => DAY_CODES.has(code))
          )
        })

      expect(unexplained).toEqual([])
    }
  )

  it('pairs every approved set of plans with its own engine version', () => {
    const hash = createHash('sha256')
    for (const [key, plan] of rendered) hash.update(`${key}\n${plan}`)

    expect({ [ENGINE_VERSION]: hash.digest('hex') }).toEqual({
      [ENGINE_VERSION]: (fingerprints as Record<string, string>)[
        ENGINE_VERSION
      ],
    })
  })
})
