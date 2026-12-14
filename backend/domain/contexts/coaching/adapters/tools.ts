import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import { PainArea, PainSeverity, ScenarioChange } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { z } from 'zod'

import { timeZoneOf } from '@/domain/contexts/athletes'
import {
  chooseWorkoutOptionAt,
  currentSeasonPlanOf,
  exploreScenario,
  forecastsOf,
  goalEventsOf,
  type KeyedWorkout,
  keyedWorkoutsOf,
  painProposalIdOf,
  proposalsOf,
  proposeScenarioAt,
  reportPain,
  workoutIdOf,
  workoutOptionsOf,
} from '@/domain/contexts/planning'
import {
  activitiesWithMatchesBetween,
  trainingLoadsBetween,
} from '@/domain/contexts/training'
import {
  readinessLoadsWindow,
  readinessToday,
} from '@/domain/contexts/wellness'
import type { AthleteScope } from '@/domain/db/connection'
import type { Forecast, Workout } from '@/domain/engine'
import { dayIn, todayFor } from '@/domain/platform/time-zone'

import { conditionAt } from '../domain/condition'
import type { AsAthlete } from './postgres'

const DAY_MS = 86_400_000

// Enough to say how a Forecast moved through a block of training, and no more of the context.
const HISTORY_WEEKS = 12

// Today as the plan counts it, furthest east for an Athlete with no zone, so every tool and the turn's note agree on it.
const todayAt = async (athlete: AthleteScope, now: Date) =>
  todayFor(now, (await timeZoneOf(athlete)) ?? null)

// Where the Provider gave no day, an Activity's day in the Athlete's zone, or in UTC without one.
const activityZoneOf = async (athlete: AthleteScope) =>
  (await timeZoneOf(athlete)) ?? 'UTC'

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// The most days the activities tool reads at once, so one call never floods the context.
const MOST_ACTIVITY_DAYS = 42

const Day = z.iso
  .date({ error: 'not a day as YYYY-MM-DD' })
  .describe('A day, as YYYY-MM-DD.')

// Zod checks a range even when a day failed, and a day it cannot read would throw.
const bothDays = ({ issues }: { issues: readonly unknown[] }) =>
  issues.length === 0

const WorkoutId = z
  .uuid()
  .describe('A Workout’s ID, as the week tool gives it.')

// What every tool answers: JSON, so text an Athlete or a device wrote stays data.
const json = (value: unknown): string => JSON.stringify(value)

/** One Workout as the Coach reads it, its reasons included, with the ID the app and a Match name it by. */
const workoutFor = (athleteId: string, { key, workout }: KeyedWorkout) => ({
  id: workoutIdOf(athleteId, key),
  ...workout,
})

const brief = (athleteId: string, keyed: KeyedWorkout) => {
  const { id, date, sport, kind, reasons } = workoutFor(athleteId, keyed)
  const { workout } = keyed
  return workout.kind === 'goal-event'
    ? { id, date, sport, kind, goalEventId: workout.goalEventId, reasons }
    : {
        id,
        date,
        sport,
        kind,
        template: workout.template,
        minutes: workout.minutes,
        trainingLoad: workout.trainingLoad,
        reasons,
      }
}

interface Measured {
  readonly sport: string
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly trainingLoad: number | null
}

// A tenth at most, so a sum of decimals reads as the athlete would add it up.
const tenths = (n: number) => Math.round(n * 10) / 10

const sumOf = (activities: readonly Measured[]) => ({
  activities: activities.length,
  trainingLoad: tenths(
    activities.reduce((sum, each) => sum + (each.trainingLoad ?? 0), 0)
  ),
  durationSeconds: activities.reduce(
    (sum, each) => sum + each.durationSeconds,
    0
  ),
})

/** What the Coach may state as a total, worked out here so it never adds numbers up itself. */
const totalsOf = (activities: readonly Measured[]) => ({
  ...sumOf(activities),
  bySport: [...new Set(activities.map(({ sport }) => sport))].map((sport) => {
    const ones = activities.filter((each) => each.sport === sport)
    const distances = ones.flatMap(({ distanceMeters }) =>
      distanceMeters === null ? [] : [distanceMeters]
    )
    return {
      sport,
      ...sumOf(ones),
      distanceMeters:
        distances.length === 0
          ? null
          : Math.round(distances.reduce((sum, each) => sum + each, 0)),
    }
  }),
})

// As the forecast tool gives it, less what names the engine and the Goal Event twice.
const outlookOf = ({
  condition,
  forecast: { engineVersion: _engine, goalEventId: _id, ...forecast },
}: {
  readonly condition: unknown
  readonly forecast: Forecast
}) => ({ condition, forecast })

const WhatIf = z.object({
  change: ScenarioChange.describe(
    'sport-hours: that many hours a week more of running or cycling, fewer when negative, in half hours. miss-week: no training in the Week from that Monday, still to come. goal-event-priority: another Priority, A, B or C, for a Goal Event, by its ID. another-strength: one more strength session a week. less-volume: each Week aims for this share, 0.5 to 0.95, of its usual Training Load and hours.'
  ),
})

const inWeek = (startsOn: string, day: string) =>
  startsOn <= day && day <= addDays(startsOn, 6)

const findWorkout = async (athlete: AthleteScope, workoutId: string) => {
  const current = await currentSeasonPlanOf(athlete)
  if (current === null) return null
  const keyed = keyedWorkoutsOf(current.plan)
  const found = keyed.find(
    ({ key }) => workoutIdOf(athlete.athleteId, key) === workoutId
  )
  return found === undefined ? null : { current, keyed, found }
}

/**
 * The Coach's tools, each bound to the one Athlete `asAthlete` acts for, so
 * none takes an Athlete and no text can point one at someone else. Each runs
 * in a short transaction of its own, and counts today from `now`, the turn's
 * one moment, so a turn never holds two todays. They read the current Season Plan, the
 * Activities and Proposals, and change the plan only by drafting a Proposal
 * through the same checks as the app's Commands, or by handing pain to the
 * safety rule.
 */
export const coachTools = (
  asAthlete: AsAthlete,
  drafted: (proposalId: string) => void,
  now: Date
): BetaRunnableTool[] => [
  betaZodTool({
    name: 'week',
    description:
      'The Week of the approved Season Plan that holds a day, today when none is given: its Phase, what the Week aims for, and each Workout with its ID and the reasons the Training Engine recorded for it.',
    inputSchema: z.object({ day: Day.optional() }),
    run: async ({ day }) =>
      json(
        await asAthlete(async (athlete) => {
          const current = await currentSeasonPlanOf(athlete)
          if (current === null) return { found: 'no approved season plan' }
          const today = await todayAt(athlete, now)
          const asked = day ?? today
          const keyed = keyedWorkoutsOf(current.plan)
          const keyedOf = new Map(keyed.map((each) => [each.workout, each]))
          for (const phase of current.plan.phases)
            for (const week of phase.weeks)
              if (inWeek(week.startsOn, asked))
                return {
                  today,
                  phase: {
                    kind: phase.kind,
                    startsOn: phase.startsOn,
                    endsOn: phase.endsOn,
                    reasons: phase.reasons,
                  },
                  week: {
                    startsOn: week.startsOn,
                    kind: week.kind,
                    trainingLoad: week.trainingLoad,
                    minutes: week.minutes,
                    reasons: week.reasons,
                  },
                  workouts: week.workouts.flatMap((w: Workout) => {
                    const each = keyedOf.get(w)
                    return each === undefined
                      ? []
                      : [brief(athlete.athleteId, each)]
                  }),
                  tradeOffs: current.plan.tradeOffs,
                }
          return {
            found: 'outside the season plan',
            planStartsOn: current.plan.startsOn,
            planEndsOn: current.plan.phases.at(-1)?.endsOn,
          }
        })
      ),
  }),
  betaZodTool({
    name: 'workout',
    description:
      'One Workout of the approved Season Plan in full: its steps, targets or exercises, and the reasons the Training Engine recorded for it.',
    inputSchema: z.object({ workoutId: WorkoutId }),
    run: async ({ workoutId }) =>
      json(
        await asAthlete(async (athlete) => {
          const found = await findWorkout(athlete, workoutId)
          return found === null
            ? { found: 'no such workout in the approved season plan' }
            : workoutFor(athlete.athleteId, found.found)
        })
      ),
  }),
  betaZodTool({
    name: 'activities',
    description: `The Activities the athlete recorded from one day to another, both included, at most ${MOST_ACTIVITY_DAYS} days apart: each one's measures, how hard they said it felt, its Match, the Workout it carried out and how the two compare step by step, and the question asked about how it departed from that Workout with the athlete's answer. With their totals over those days: Training Load and time in all, and per Sport the time, distance and Training Load.`,
    inputSchema: z
      .object({ from: Day, until: Day })
      .refine(({ from, until }) => from <= until, {
        message: 'until is before from',
        path: ['until'],
        when: bothDays,
      })
      // Refused rather than cut short, so the Coach never reads the days it left out as days without training.
      .refine(({ from, until }) => until <= addDays(from, MOST_ACTIVITY_DAYS), {
        message: `from and until are more than ${MOST_ACTIVITY_DAYS} days apart; ask for the days in parts`,
        path: ['until'],
        when: bothDays,
      }),
    run: async ({ from, until }) =>
      json(
        await asAthlete(async (athlete) => {
          const zone = await activityZoneOf(athlete)
          // A day either side, then each kept by its day as Matches count it: the Provider's own, else where the Athlete is.
          const activities = (
            await activitiesWithMatchesBetween(
              athlete,
              new Date(`${addDays(from, -1)}T00:00:00Z`),
              new Date(`${addDays(until, 2)}T00:00:00Z`)
            )
          )
            .filter(({ startedAt, startedOn }) => {
              const day = startedOn ?? dayIn(startedAt, zone)
              return from <= day && day <= until
            })
            .map(
              ({
                athleteId: _athlete,
                paceByHeartRate: _pace,
                startedOn: _day,
                ...each
              }) => each
            )
          return { from, until, activities, totals: totalsOf(activities) }
        })
      ),
  }),
  betaZodTool({
    name: 'condition',
    description:
      'The athlete’s Fitness, Fatigue and Form at the end of today, worked out from the Training Load of their Activities, and today’s Readiness as the Training Engine judged it: ready, go-easier or easy-only, or null with too little to judge, its reasons, and each part, such as sleep, resting heart rate, HRV and Form as they woke, against their usual range, with its Provider and how far it can be trusted, and another Provider’s value of the same day when the two truly disagree, which the judgement does not use. A part named for a Check-in question, energy, soreness, motivation or perceived-readiness, is the athlete’s own answer to today’s Check-in, worse, usual, better or it-hurts, not a measurement; soreness that hurts has already reached the pain rule as a Pain Report, so never report that pain again. Readiness never names an illness.',
    inputSchema: z.object({}),
    run: async () =>
      json(
        await asAthlete(async (athlete) => {
          const kept = (await timeZoneOf(athlete)) ?? null
          const today = todayFor(now, kept)
          // One read for both, Readiness's window being the longer.
          const window = readinessLoadsWindow(today)
          const loads = await trainingLoadsBetween(
            athlete,
            window.from,
            window.until
          )
          const { stored } = await readinessToday(athlete, {
            now,
            timeZone: kept,
            loads,
          })
          return {
            today,
            condition: conditionAt(loads, today, kept ?? 'UTC'),
            readiness: stored.readiness,
          }
        })
      ),
  }),
  betaZodTool({
    name: 'forecast',
    description:
      'The stored Forecast of each Goal Event not yet past, or of one: what the athlete could likely do today and on the day if the plan goes as planned, each a range of times in seconds with the likely middle, how sure TrainWise is, how likely each Target is, what it rests on, what holds it back, what would most help, and how it stood at the end of each of the last 12 weeks. Use these numbers; never work out a forecast of your own.',
    inputSchema: z.object({
      goalEventId: z
        .uuid()
        .optional()
        .describe('A Goal Event’s ID, as the week tool gives it.'),
    }),
    run: async ({ goalEventId }) =>
      json(
        await asAthlete(async (athlete) => {
          const events = new Map(
            (await goalEventsOf(athlete)).map((event) => [event.id, event])
          )
          const forecasts = (await forecastsOf(athlete, now)).filter(
            (each) =>
              goalEventId === undefined || each.goalEventId === goalEventId
          )
          if (forecasts.length === 0) return { found: 'no forecast yet' }
          return forecasts.map(
            ({ goalEventId: id, day, forecast, history }) => {
              const { engineVersion: _engine, ...rest } = forecast
              return {
                goalEvent: events.get(id) ?? { id },
                workedOutOn: day,
                ...rest,
                history: history
                  .slice(-HISTORY_WEEKS)
                  .map(({ weekOf, confidence, onTheDay }) => ({
                    weekOf,
                    confidence,
                    onTheDay,
                  })),
              }
            }
          )
        })
      ),
  }),
  betaZodTool({
    name: 'waiting_proposals',
    description:
      'The Proposals waiting for the athlete’s approval: why each is made, and each Workout it changes, before by ID and after in full.',
    inputSchema: z.object({}),
    run: async () =>
      json(
        await asAthlete(async (athlete) =>
          (await proposalsOf(athlete)).map(({ proposal, changes }) => ({
            id: proposal.id,
            reasons: proposal.reasons,
            changes: changes.map(({ before, after }) => ({
              before:
                before === null ? null : workoutIdOf(athlete.athleteId, before),
              after:
                after === null ? null : workoutFor(athlete.athleteId, after),
            })),
          }))
        )
      ),
  }),
  betaZodTool({
    name: 'workout_options',
    description:
      'The ways the Training Engine has checked to change one Workout from today to the end of next Week: move it, swap it with another, shorten it or make it easier. Today’s Workout can only move to a later day, and only while nothing today is done. Each says what it would become and the rules it would break, none when it is offered.',
    inputSchema: z.object({ workoutId: WorkoutId }),
    run: async ({ workoutId }) =>
      json(
        await asAthlete(async (athlete) => {
          const options = (await workoutOptionsOf(athlete, now)).find(
            ({ key }) => workoutIdOf(athlete.athleteId, key) === workoutId
          )
          return (options?.options ?? []).map((option) => ({
            kind: option.kind,
            date: option.workout.date,
            swapWith:
              option.swapWith === null
                ? null
                : workoutIdOf(athlete.athleteId, option.swapWith),
            workout: option.workout,
            week: option.week,
            breaks: option.violations,
          }))
        })
      ),
  }),
  betaZodTool({
    name: 'propose_workout_option',
    description:
      'Drafts a Proposal from one Workout Option that workout_options offered, so it waits for the athlete’s approval in the app. Name the option by its Workout, kind, day and, for a swap, the other Workout.',
    inputSchema: z.object({
      workoutId: WorkoutId,
      kind: z.enum(['move', 'swap', 'shorten', 'ease']),
      date: Day,
      swapWith: WorkoutId.nullable(),
    }),
    run: async (chosen) => {
      const proposalId = uuidv7()
      const answer = await asAthlete((athlete) =>
        chooseWorkoutOptionAt(athlete, { proposalId, ...chosen }, now)
      )
      if (answer.status !== 'accepted')
        return json({ drafted: false, reason: answer.reason })
      drafted(proposalId)
      return json({
        drafted: true,
        proposalId,
        waits: 'for the athlete’s approval',
      })
    },
  }),
  betaZodTool({
    name: 'explore_scenario',
    description:
      'Explores a what-if on a copy of the approved Season Plan, which stays as it is: the Training Engine plans the season with the change and compares it with the plan as it is. Answers each Week that would change from the one holding tomorrow, its Training Load and minutes in all and per Sport before and after, with the reasons the Training Engine recorded for its new Week; every other Week stays as it is. For each Goal Event ahead, Fitness, Fatigue and Form the morning of it and its Forecast, a range of times in seconds with how sure TrainWise is, on the plan as it is, before, and with the change, after. Then the trade-offs the change makes that the plan as it is does not, and whether propose_scenario can make it a Proposal, or why not. When the Training Engine cannot plan it, it answers why, with the rules it would break.',
    inputSchema: WhatIf,
    run: async ({ change }) =>
      json(
        await asAthlete(async (athlete) => {
          const explored = await exploreScenario(athlete, change, now)
          if (explored.status === 'refused')
            return {
              explored: false,
              reason: explored.reason,
              breaks: explored.violations,
            }
          const events = new Map(
            (await goalEventsOf(athlete)).map((event) => [event.id, event])
          )
          const { proposal } = explored
          return {
            explored: true,
            changedWeeks: explored.weeks
              .filter(({ changed }) => changed)
              .map(({ changed: _changed, ...week }) => week),
            goalEvents: explored.goalEvents.map(
              ({ goalEventId, before, after }) => ({
                goalEvent: events.get(goalEventId) ?? { id: goalEventId },
                before: outlookOf(before),
                after: outlookOf(after),
              })
            ),
            tradeOffs: explored.tradeOffs,
            proposal:
              proposal.status === 'possible'
                ? { possible: true }
                : {
                    possible: false,
                    reason: proposal.reason,
                    breaks: proposal.violations,
                  },
          }
        })
      ),
  }),
  betaZodTool({
    name: 'propose_scenario',
    description:
      'Drafts a Proposal from a what-if that explore_scenario said can be one, so it waits for the athlete’s approval in the app, and approving it makes the plan the what-if showed. It changes only Workouts, never a setting such as a Goal Event’s Priority, their Availability or their time off, so never say it does. It explores the change again from the plan as it is now, so name the same change.',
    inputSchema: WhatIf,
    run: async ({ change }) => {
      const proposalId = uuidv7()
      const answer = await asAthlete((athlete) =>
        proposeScenarioAt(athlete, { id: proposalId, change }, now)
      )
      if (answer.status !== 'accepted')
        return json({ drafted: false, reason: answer.reason })
      drafted(proposalId)
      return json({
        drafted: true,
        proposalId,
        waits: 'for the athlete’s approval',
      })
    },
  }),
  betaZodTool({
    name: 'report_pain',
    description:
      'Hands pain the athlete described, and agreed to report, to TrainWise’s safety rule, which keeps the report and offers a Proposal easing the coming days as far as the Training Engine’s Restriction asks.',
    inputSchema: z.object({
      area: PainArea,
      severity: PainSeverity,
      changesMovement: z
        .boolean()
        .describe('Whether it changes how they move, such as a limp.'),
    }),
    run: async (report) => {
      const id = uuidv7()
      const eased = await asAthlete((athlete) =>
        reportPain(athlete, { id, ...report }, { createdAt: now, at: now })
      )
      if (eased.proposal.status === 'drafted') drafted(painProposalIdOf(id))
      return json({
        reported: true,
        easing: eased.easing,
        proposal: eased.proposal.status,
        ...(eased.proposal.status === 'drafted'
          ? { proposalId: painProposalIdOf(id) }
          : {}),
      })
    },
  }),
]
