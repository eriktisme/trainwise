import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf, weekdayIndex } from './days'
import { easePain } from './pain'
import { easierDay } from './easier-day'
import { forecastGoalEvent } from './forecast'
import { goldenForecastInputs } from './golden/forecasts'
import { missEveryFourth } from './golden/missed'
import { PAIN_CASES } from './golden/pain'
import { readinessSeasons } from './golden/readiness'
import { SCENARIOS } from './golden/scenarios'
import { optionsFor } from './options'
import type { PlanInput } from './index'
import type { Workout } from './plan'
import { planSeason } from './plan-season'
import { planScenario, type ScenarioChange } from './scenario'
import {
  BREAK_REASONS,
  FORECAST_REASONS,
  PHASE_REASONS,
  PROPOSAL_REASONS,
  READINESS_REASONS,
  type ReasonMeaning,
  SCENARIO_REFUSALS,
  TRADE_OFF_REASONS,
  WEEK_REASONS,
  WORKOUT_REASONS,
} from './reasons'

type Meanings = Readonly<Record<string, ReasonMeaning>>

// Each reason that its place's table leaves out, as `place code(param)`.
const undescribed = (
  place: string,
  meanings: Meanings,
  reasons: readonly {
    readonly code: string
    readonly params?: Readonly<Record<string, unknown>>
  }[]
): string[] =>
  reasons.flatMap(({ code, params }) => {
    const meaning = meanings[code]
    if (meaning === undefined) return [`${place} ${code}`]
    return Object.keys(params ?? {})
      .filter((param) => !meaning.params.includes(param))
      .map((param) => `${place} ${code}(${param})`)
  })

const ofWorkouts = (workouts: readonly (Workout | null)[]) =>
  workouts.flatMap((workout) =>
    workout === null
      ? []
      : undescribed('workout', WORKOUT_REASONS, workout.reasons)
  )

const unique = (found: readonly string[]) => [...new Set(found)]

const SEASONS = Object.entries(SCENARIOS)

// A Proposal can carry Readiness's reasons as well as its own.
const PROPOSAL: Meanings = { ...PROPOSAL_REASONS, ...READINESS_REASONS }

describe('what each reason means', () => {
  it.each(SEASONS)(
    'describes every reason the %s plan carries, with every param, where the Coach reads it',
    (_, input) => {
      const plan = planSeason(input)
      const missing = [
        ...undescribed('trade-off', TRADE_OFF_REASONS, plan.tradeOffs),
        ...plan.phases.flatMap((phase) => [
          ...undescribed('phase', PHASE_REASONS, phase.reasons),
          ...phase.weeks.flatMap((week) => [
            ...undescribed('week', WEEK_REASONS, week.reasons),
            ...ofWorkouts(week.workouts),
          ]),
        ]),
      ]

      expect(unique(missing)).toEqual([])
    }
  )

  it.each(SEASONS)(
    'describes every reason of the %s season’s Workout Options, Missed Workouts and easier days',
    (key, input) => {
      const plan = planSeason(input)
      const weeks = plan.phases.flatMap((phase) => phase.weeks)
      const options = weeks
        .slice(0, 3)
        .flatMap((week) =>
          week.workouts.flatMap((workout) =>
            optionsFor(
              input,
              plan,
              workout,
              dayOf(dayNumber(week.startsOn) - 1)
            )
          )
        )
      const missed = missEveryFourth(input)
      const season = readinessSeasons().find(([each]) => each === key)?.[1]
      const first = season?.[0]?.day ?? plan.startsOn
      const mondayOf = (day: string) =>
        dayNumber(day) - weekdayIndex(dayNumber(day))
      const later = mondayOf(plan.startsOn) - mondayOf(first)
      const easier = (season ?? []).flatMap((morning) => {
        const made = easierDay(input, plan, {
          ...morning,
          day: dayOf(dayNumber(morning.day) + later),
        })
        return made === null ? [] : [made]
      })

      expect(
        unique([
          ...options.flatMap((option) => [
            ...undescribed('proposal', PROPOSAL, [option.reason]),
            ...undescribed('break', BREAK_REASONS, option.violations),
            ...ofWorkouts(option.changes.map(({ to }) => to)),
          ]),
          ...missed.flatMap(({ resolved }) => [
            ...undescribed(
              'proposal',
              PROPOSAL,
              resolved.resolutions.map(({ reason }) => reason)
            ),
            ...ofWorkouts(resolved.changes.map(({ to }) => to)),
          ]),
          ...easier.flatMap((made) => [
            ...undescribed('proposal', PROPOSAL, made.reasons),
            ...ofWorkouts(made.changes.map(({ to }) => to)),
          ]),
        ])
      ).toEqual([])
    }
  )

  it('describes every reason of a Pain Report’s Proposal, each day’s Readiness and each Forecast', () => {
    const base = SCENARIOS['two-event'] as PlanInput
    const plan = planSeason(base)
    const eased = PAIN_CASES.flatMap(({ reports }) => {
      const made = easePain({ ...base, painReports: reports }, plan, 'pain', {
        date: reports.at(-1)?.reportedOn ?? base.startsOn,
        begun: false,
      })
      return made === null ? [] : [made]
    })
    const forecasts = goldenForecastInputs().map(forecastGoalEvent)

    expect(
      unique([
        ...eased.flatMap((made) => [
          ...undescribed('proposal', PROPOSAL, made.reasons),
          ...ofWorkouts(made.changes.map(({ after }) => after)),
        ]),
        ...readinessSeasons().flatMap(([, season]) =>
          season.flatMap((day) =>
            undescribed('readiness', READINESS_REASONS, day.reasons)
          )
        ),
        ...forecasts.flatMap((forecast) =>
          undescribed('forecast', FORECAST_REASONS, [
            ...('factors' in forecast ? forecast.factors : []),
            ...forecast.gaps,
            ...forecast.improvements,
          ])
        ),
      ])
    ).toEqual([])
  })

  it.each(SEASONS)(
    'describes why each what-if of the %s season that cannot be explored was refused',
    (_, input) => {
      const plan = planSeason(input)
      const [event] = input.goalEvents
      const refusing: ScenarioChange[] = [
        { kind: 'sport-hours', sport: 'running', hours: -1000 },
        { kind: 'sport-hours', sport: 'cycling', hours: -1 },
        { kind: 'miss-week', weekOf: plan.startsOn },
        { kind: 'miss-week', weekOf: '2040-01-02' },
        { kind: 'goal-event-priority', goalEventId: 'none', priority: 'A' },
        ...(event === undefined
          ? []
          : [
              {
                kind: 'goal-event-priority' as const,
                goalEventId: event.id,
                priority: event.priority,
              },
            ]),
      ]
      const refusals = refusing.flatMap((change) => {
        const planned = planScenario(input, change, plan, input.startsOn)
        return 'refused' in planned ? [planned.refused] : []
      })

      expect(refusals.length).toBeGreaterThan(0)
      expect(
        unique(undescribed('what-if', SCENARIO_REFUSALS, refusals))
      ).toEqual([])
    }
  )
})
