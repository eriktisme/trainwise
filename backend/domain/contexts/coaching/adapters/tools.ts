import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import {
  type Clock,
  type CoachTool,
  PainArea,
  PainSeverity,
  ScenarioChange,
} from '@repo/contracts'

import type { CoachDrafted, ToolCall } from '../app/ports'
import { v5 as uuidv5 } from 'uuid'
import { z } from 'zod'

import {
  chosenSportsOf,
  interruptionsOf,
  timeZoneOf,
} from '@/domain/contexts/athletes'
import {
  type HevyExerciseTemplate,
  listedExercisesOf,
  searchExerciseListOf,
} from '@/domain/contexts/providers'
import {
  chooseWorkoutOptionAt,
  currentSeasonPlanOf,
  notPlannedOf,
  seasonPlanWithPastOf,
  draftExerciseChangeAt,
  exerciseMarksOf,
  exploreScenario,
  forecastsOf,
  goalEventsOf,
  type KeyedWorkout,
  keyedWorkoutsOf,
  lastPageOf,
  proposalsOf,
  proposeScenarioAt,
  workoutIdOf,
  workoutOptionsOf,
} from '@/domain/contexts/planning'
import {
  activitiesWithMatchesBetween,
  missedWorkoutsOf,
  trainingLoadsBetween,
  workoutsDoneBetween,
} from '@/domain/contexts/training'
import {
  readinessLoadsWindow,
  readinessToday,
} from '@/domain/contexts/wellness'
import type { AthleteScope } from '@/domain/db/connection'
import {
  catalogueKeyOf,
  closestExercise,
  EXERCISES,
  type ExerciseKey,
  type Forecast,
  type ListedExercise,
  MOST_EXERCISES,
  STRENGTH_EXERCISES,
  takesWeight,
  type Violation,
  type Workout,
  workoutFuelling,
} from '@/domain/engine'
import {
  clockIn,
  dayIn,
  recordedZone,
  todayFor,
} from '@/domain/platform/time-zone'

import { cardFrom, READ_FIRST } from '../domain/card'
import { conditionAt } from '../domain/condition'
import {
  activityMeasures,
  comparisonShown,
  condition as conditionShown,
  factorsShown,
  fuellingShown,
  goalEventShown,
  historyShown,
  metres,
  minutes,
  plannedLoad,
  raceClockOf,
  raceRange,
  readinessShown,
  seconds,
  shownDay,
  startedShown,
  targetTimes,
  trainingLoad,
  workoutShown,
  whatToWorkOnShown,
  workoutStatus,
  type WorkoutStatus,
} from '../domain/display'
import type { AsAthlete } from './postgres'

const DAY_MS = 86_400_000

const EXERCISE_KEYS = STRENGTH_EXERCISES as [ExerciseKey, ...ExerciseKey[]]

// The catalogue, so the Coach names only Exercises the Training Engine can prescribe.
const CatalogExercise = z
  .enum(EXERCISE_KEYS)
  .describe(
    `An Exercise from the catalogue: ${EXERCISE_KEYS.map(
      (key) =>
        `${key} (${EXERCISES[key].name}${EXERCISES[key].weighted ? ', needs a gym' : ''})`
    ).join('; ')}.`
  )

// One from the athlete's Hevy list, by the ID the hevy_exercises tool gives.
const HevyExercise = z
  .object({
    hevyExerciseId: z
      .string()
      .min(1)
      .max(64)
      .describe('Its ID, as the hevy_exercises tool gives it.'),
  })
  .describe('An exercise from the athlete’s Hevy list.')

const ChosenExercise = z.union([CatalogExercise, HevyExercise])

const HeldExercise = z
  .string()
  .min(1)
  .max(64)
  .describe('An Exercise the Workout holds, by the key the workout tool shows.')

// Hevy's muscle groups and equipment categories, from its API spec.
const MUSCLE_GROUPS = [
  'abdominals',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'quadriceps',
  'hamstrings',
  'calves',
  'glutes',
  'abductors',
  'adductors',
  'lats',
  'upper_back',
  'traps',
  'lower_back',
  'chest',
  'cardio',
  'neck',
  'full_body',
  'other',
] as const
const EQUIPMENT = [
  'none',
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'plate',
  'resistance_band',
  'suspension',
  'other',
] as const

// Enough to choose from, and few enough that one search never floods the context.
const MOST_FOUND = 10

const listedOf = (template: HevyExerciseTemplate): ListedExercise => ({
  hevyTemplateId: template.id,
  title: template.title,
  type: template.type,
  primaryMuscleGroup: template.primaryMuscleGroup,
  equipment: template.equipment,
})

// What the Coach needs to choose: whether TrainWise has it in its catalogue, else which one it would be sized from, if any.
const foundShown = (
  template: HevyExerciseTemplate,
  marks: ReadonlyMap<string, 'like' | 'avoid'>
) => {
  const listed = listedOf(template)
  const mark = marks.get(template.id)
  const catalogue = catalogueKeyOf(template.id)
  const sizedFrom = catalogue === null ? closestExercise(listed) : null
  return {
    hevyExerciseId: template.id,
    title: template.title,
    muscleGroup: template.primaryMuscleGroup,
    equipment: template.equipment,
    custom: template.isCustom,
    ...(mark === undefined
      ? {}
      : { athlete: mark === 'like' ? 'likes' : 'avoids' }),
    ...(catalogue !== null
      ? { catalogue }
      : sizedFrom === null
        ? { forStrength: false }
        : { sizedFrom, needsGym: takesWeight(listed) }),
  }
}

// Enough to say how a Forecast moved through a block of training, and no more of the context.
const HISTORY_WEEKS = 12

// Today as the plan counts it, furthest east for an Athlete with no zone, so every tool and the turn's note agree on it.
const todayAt = async (athlete: AthleteScope, now: Date) =>
  todayFor(now, (await timeZoneOf(athlete)) ?? null)

// Each rule broken, on its day as the app shows it, so the Coach quotes the day rather than writing one.
export const breaksShown = (violations: readonly Violation[], today: string) =>
  violations.map(({ code, date }) => ({ code, date: shownDay(date, today) }))

// Where the Provider gave no day, an Activity's day in the Athlete's zone, or in UTC without one.
const activityZoneOf = async (athlete: AthleteScope) =>
  recordedZone(await timeZoneOf(athlete))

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

// Fixed, so the same turn drafting the same thing always names the same draft.
const DRAFT_NAMESPACE = 'a98da251-64c8-41bf-b504-dc7a8ecf1040'

// Keys sorted at every level, so the same input written in another order names the same draft.
const canonical = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value !== null && typeof value === 'object'
      ? `{${Object.keys(value)
          .toSorted((a, b) => a.localeCompare(b))
          .map(
            (key) =>
              `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`
          )
          .join(',')}}`
      : JSON.stringify(value)

/**
 * A draft's ID, from the turn and what it drafts, so drafting the same thing
 * again in the turn, or in the turn taken over after its request died, names
 * the same draft, which idempotent drafting answers without a second.
 */
const draftIdOf = (turnId: string, tool: CoachTool, input: object): string =>
  uuidv5(`${turnId}:${tool}:${canonical(input)}`, DRAFT_NAMESPACE)

// What every tool answers: JSON, so text an Athlete or a device wrote stays data.
const json = (value: unknown): string => JSON.stringify(value)

/** One Workout as the Coach reads it, its reasons and fuelling included, with the ID the app and a Match name it by. */
const workoutFor = (
  athleteId: string,
  { key, workout }: KeyedWorkout,
  today: string
) => {
  const fuelling = fuellingShown(workoutFuelling(workout))
  return {
    id: workoutIdOf(athleteId, key),
    ...workoutShown(workout, today),
    ...(fuelling.length === 0 ? {} : { fuelling }),
  }
}

const brief = (
  athleteId: string,
  keyed: KeyedWorkout,
  today: string,
  status: WorkoutStatus
) => {
  const id = workoutIdOf(athleteId, keyed.key)
  const { workout } = keyed
  const { date, sport, kind, reasons } = workout
  const day = shownDay(date, today)
  return workout.kind === 'goal-event'
    ? {
        id,
        date: day,
        sport,
        kind,
        goalEventId: workout.goalEventId,
        status,
        reasons,
      }
    : {
        id,
        date: day,
        sport,
        kind,
        template: workout.template,
        minutes: minutes(workout.minutes),
        trainingLoad: plannedLoad(workout.trainingLoad),
        status,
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
  trainingLoad: trainingLoad(
    tenths(activities.reduce((sum, each) => sum + (each.trainingLoad ?? 0), 0))
  ),
  duration: seconds(
    activities.reduce((sum, each) => sum + each.durationSeconds, 0)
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
      distance:
        distances.length === 0
          ? null
          : metres(Math.round(distances.reduce((sum, each) => sum + each, 0))),
    }
  }),
})

// As the forecast tool gives it, less what names the engine and the Goal Event twice.
interface Totals {
  readonly trainingLoad: number
  readonly minutes: number
  readonly running: number
  readonly cycling: number
  readonly strength: number
}

const totalsShown = (totals: Totals) => ({
  trainingLoad: plannedLoad(totals.trainingLoad),
  minutes: minutes(totals.minutes),
  running: minutes(totals.running),
  cycling: minutes(totals.cycling),
  strength: minutes(totals.strength),
})

const rangesOf = (forecast: Forecast) =>
  forecast.kind === 'range' ? [forecast.today, forecast.onTheDay] : []

// A what-if's Goal Event the morning of it, its Forecast in the clock both outlooks share.
const outlookOf = (
  {
    condition,
    forecast,
  }: {
    readonly condition: {
      readonly fitness: number
      readonly fatigue: number
    } | null
    readonly forecast: Forecast
  },
  clock: Clock
) => ({
  condition: condition === null ? null : conditionShown(condition),
  forecast: {
    kind: forecast.kind,
    confidence: forecast.confidence,
    ...(forecast.kind === 'range'
      ? {
          today: raceRange(forecast.today, clock),
          onTheDay: raceRange(forecast.onTheDay, clock),
          targets: forecast.targets.map(({ which, outlook }) => ({
            which,
            outlook,
          })),
        }
      : {}),
    factors: factorsShown(forecast.factors),
    gaps: forecast.gaps,
    improvements: forecast.improvements,
  },
})

const WhatIf = z.object({
  change: ScenarioChange.describe(
    'sport-hours: that many hours a week more of running or cycling, fewer when negative, in half hours. miss-week: no training in the Week from that Monday, still to come. goal-event-priority: another Priority, A, B or C, for a Goal Event, by its ID. another-strength: one more strength session a week. less-volume: each Week aims for this share, 0.5 to 0.95, of its usual Training Load and hours. strength-focus: every strength session built for lower body or full body, the Training Engine choosing the exercises; it changes the plan, not the Strength Focus they chose under What you train, which they change there to keep it.'
  ),
})

/** The ID of the Threshold Test waiting for each Sport, which a Forecast's refresh-threshold improvement points at. */
const thresholdTestsWaiting = (
  waiting: Awaited<ReturnType<typeof proposalsOf>>
): ReadonlyMap<string, string> =>
  new Map(
    waiting.flatMap(({ proposal }) =>
      proposal.reasons.flatMap(({ code, params }) =>
        code === 'threshold-test' ? [[String(params.sport), proposal.id]] : []
      )
    )
  )

/** The waiting Proposals as the Coach reads them: each Workout changed before by ID and its day in the plan now, so it can say where a change moves it from, and after in full. */
export const proposalsShown = (
  athleteId: string,
  waiting: Awaited<ReturnType<typeof proposalsOf>>,
  planned: readonly KeyedWorkout[],
  today: string
) => {
  const dayOf = new Map(
    planned.map(({ key, workout }) => [key, shownDay(workout.date, today)])
  )
  return waiting.map(({ proposal, changes }) => ({
    id: proposal.id,
    reasons: proposal.reasons,
    changes: changes.map(({ before, after }) => ({
      before:
        before === null
          ? null
          : {
              id: workoutIdOf(athleteId, before),
              date: dayOf.get(before) ?? null,
            },
      after: after === null ? null : workoutFor(athleteId, after, today),
    })),
  }))
}

const inWeek = (startsOn: string, day: string) =>
  startsOn <= day && day <= addDays(startsOn, 6)

// A day either side, then each kept by its day as Matches count it: the Provider's own, else where the Athlete is.
const activitiesOn = async (
  athlete: AthleteScope,
  zone: string,
  from: string,
  until: string
) =>
  (
    await activitiesWithMatchesBetween(
      athlete,
      new Date(`${addDays(from, -1)}T00:00:00Z`),
      new Date(`${addDays(until, 2)}T00:00:00Z`)
    )
  ).filter(({ startedAt, startedOn }) => {
    const day = startedOn ?? dayIn(startedAt, zone)
    return from <= day && day <= until
  })

const findWorkout = async (athlete: AthleteScope, workoutId: string) => {
  const current = await seasonPlanWithPastOf(athlete)
  if (current === null) return null
  const keyed = keyedWorkoutsOf(current.plan)
  const found = keyed.find(
    ({ key }) => workoutIdOf(athlete.athleteId, key) === workoutId
  )
  return found === undefined ? null : { current, keyed, found }
}

// Left out with nothing left out, so the week tool reads as before for an Athlete who never declined a Draft.
const notPlannedShown = async (athlete: AthleteScope, today: string) => {
  const left = await notPlannedOf(athlete)
  if (left === null) return {}
  return {
    notPlanned: left.changes.map((change) => ({
      change: change.kind,
      ...('name' in change ? { name: change.name } : {}),
      ...('date' in change ? { date: shownDay(change.date, today) } : {}),
      ...('endsOn' in change && change.endsOn !== null
        ? { endsOn: shownDay(change.endsOn, today) }
        : {}),
    })),
  }
}

/**
 * The Coach's tools, each bound to the one Athlete `asAthlete` acts for, so
 * none takes an Athlete and no text can point one at someone else. Each runs
 * in a short transaction of its own, and counts today from `now`, the turn's
 * one moment, so a turn never holds two todays. They read the current Season Plan, the
 * Activities and Proposals, and change nothing themselves: they draft a
 * Proposal through the same checks as the app's Commands, or a Pain Report,
 * each waiting for the Athlete, named from `turnId` and what it drafts.
 */
export const coachTools = (
  asAthlete: AsAthlete,
  drafted: (event: CoachDrafted) => void,
  now: Date,
  turnId: string,
  seen: () => readonly ToolCall[] = () => []
): BetaRunnableTool[] => [
  betaZodTool({
    name: 'week',
    description:
      'The Week of the approved Season Plan that holds a day, today when none is given: its Phase and which week of it this is, what the Week aims for, each Workout with its ID, whether it is done, missed, still planned from today on, or, on a day before today, `no-activity`, with no Activity that carried it out and not yet marked missed, and the reasons the Training Engine recorded for it, the Activities recorded in the Week on the days the plan covers, leaving out any the athlete said was not training, each with the Workout it carried out, if any, and whether in full, and their totals, and the athlete’s Goal Events, which reasons name by ID. When the athlete declined a Draft of their plan, notPlanned lists the changes they made that the plan therefore leaves out, such as a Goal Event added.',
    inputSchema: z.object({ day: Day.optional() }),
    run: async ({ day }) =>
      json(
        await asAthlete(async (athlete) => {
          const current = await seasonPlanWithPastOf(athlete)
          if (current === null) return { found: 'no approved season plan' }
          const today = await todayAt(athlete, now)
          const asked = day ?? today
          const keyed = keyedWorkoutsOf(current.plan)
          const keyedOf = new Map(keyed.map((each) => [each.workout, each]))
          for (const phase of current.plan.phases)
            for (const week of phase.weeks)
              if (inWeek(week.startsOn, asked)) {
                const until = addDays(week.startsOn, 6)
                const done = await workoutsDoneBetween(
                  athlete,
                  week.startsOn,
                  until
                )
                const missed = new Set(
                  (await missedWorkoutsOf(athlete, week.startsOn)).flatMap(
                    ({ workoutId, date }) => (date <= until ? [workoutId] : [])
                  )
                )
                // Done when an Activity carried it out or stood in for it, missed once TrainWise marked it so.
                const statusOf = (id: string, date: string) =>
                  workoutStatus(
                    { done: done.has(id), missed: missed.has(id) },
                    date,
                    today
                  )
                const zone = await activityZoneOf(athlete)
                const from =
                  current.plan.startsOn > week.startsOn
                    ? current.plan.startsOn
                    : week.startsOn
                // The Week's training, as the phone counts it: on the days the plan covers, never one the athlete said was not training.
                const recorded = (
                  await activitiesOn(athlete, zone, week.startsOn, until)
                ).filter(
                  ({ startedAt, startedOn, match }) =>
                    (startedOn ?? dayIn(startedAt, zone)) >= from &&
                    match?.status !== 'not-training'
                )
                return {
                  today: shownDay(today, today),
                  phase: {
                    kind: phase.kind,
                    startsOn: shownDay(phase.startsOn, today),
                    endsOn: shownDay(phase.endsOn, today),
                    reasons: phase.reasons,
                  },
                  week: {
                    startsOn: shownDay(week.startsOn, today),
                    endsOn: shownDay(until, today),
                    // Said only in the Week the plan begins in, whose earlier days it never planned.
                    ...(from === week.startsOn
                      ? {}
                      : { planBeginsOn: shownDay(from, today) }),
                    kind: week.kind,
                    trainingLoad: plannedLoad(week.trainingLoad),
                    minutes: minutes(week.minutes),
                    inPhase: {
                      week: phase.weeks.indexOf(week) + 1,
                      of: phase.weeks.length,
                    },
                    reasons: week.reasons,
                  },
                  // What was recorded in the Week, each with the Workout it carried out, so the Coach never reads the Week's done time from elsewhere.
                  done: {
                    activities: recorded.map((each) => ({
                      id: each.id,
                      sport: each.sport,
                      date: shownDay(
                        each.startedOn ?? dayIn(each.startedAt, zone),
                        today
                      ),
                      duration: seconds(each.durationSeconds),
                      distance:
                        each.distanceMeters === null
                          ? null
                          : metres(each.distanceMeters),
                      trainingLoad:
                        each.trainingLoad === null
                          ? null
                          : trainingLoad(each.trainingLoad),
                      workoutId:
                        each.match !== null && 'workoutId' in each.match
                          ? each.match.workoutId
                          : null,
                      completion:
                        each.match !== null && 'comparison' in each.match
                          ? each.match.comparison.completion
                          : null,
                    })),
                    totals: sumOf(recorded),
                  },
                  workouts: week.workouts.flatMap((w: Workout) => {
                    const each = keyedOf.get(w)
                    return each === undefined
                      ? []
                      : [
                          brief(
                            athlete.athleteId,
                            each,
                            today,
                            statusOf(
                              workoutIdOf(athlete.athleteId, each.key),
                              w.date
                            )
                          ),
                        ]
                  }),
                  tradeOffs: current.plan.tradeOffs,
                  // Reasons name a Goal Event by its ID alone.
                  goalEvents: (await goalEventsOf(athlete)).map((event) => ({
                    id: event.id,
                    name: event.name,
                    date: shownDay(event.date, today),
                    sport: event.sport,
                    priority: event.priority,
                  })),
                  ...(await notPlannedShown(athlete, today)),
                }
              }
          const endsOn = current.plan.phases.at(-1)?.endsOn
          return {
            found: 'outside the season plan',
            planStartsOn: shownDay(current.plan.startsOn, today),
            planEndsOn: endsOn === undefined ? null : shownDay(endsOn, today),
            ...(await notPlannedShown(athlete, today)),
          }
        })
      ),
  }),
  betaZodTool({
    name: 'workout',
    description:
      'One Workout of the approved Season Plan in full: its steps, targets or exercises, the reasons the Training Engine recorded for it, and for a long run or ride its fuelling, what to eat and drink before, during and after, in the app’s words.',
    inputSchema: z.object({ workoutId: WorkoutId }),
    run: async ({ workoutId }) =>
      json(
        await asAthlete(async (athlete) => {
          const found = await findWorkout(athlete, workoutId)
          return found === null
            ? { found: 'no such workout in the approved season plan' }
            : workoutFor(
                athlete.athleteId,
                found.found,
                await todayAt(athlete, now)
              )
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
          const today = await todayAt(athlete, now)
          const activities = await activitiesOn(athlete, zone, from, until)
          return {
            from: shownDay(from, today),
            until: shownDay(until, today),
            activities: activities.map((each) => ({
              id: each.id,
              sport: each.sport,
              name: each.name,
              // On the Athlete's own clock, as the app shows it.
              started: startedShown(
                dayIn(each.startedAt, zone),
                clockIn(each.startedAt, zone),
                today
              ),
              ...activityMeasures(each),
              provider: each.provider,
              deviceName: each.deviceName ?? null,
              effort: each.effort,
              match:
                each.match === null || !('comparison' in each.match)
                  ? each.match
                  : {
                      status: each.match.status,
                      workoutId: each.match.workoutId,
                      workoutDate: shownDay(each.match.workoutDate, today),
                      comparison: comparisonShown(each.match.comparison),
                    },
              question:
                each.question === null
                  ? null
                  : {
                      ...each.question,
                      expiresOn: shownDay(each.question.expiresOn, today),
                    },
            })),
            totals: totalsOf(activities),
          }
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
          const condition = conditionAt(loads, today, recordedZone(kept))
          return {
            today: shownDay(today, today),
            condition: condition === null ? null : conditionShown(condition),
            readiness:
              stored.readiness === null
                ? null
                : readinessShown(stored.readiness, today),
          }
        })
      ),
  }),
  betaZodTool({
    name: 'forecast',
    description:
      'The stored Forecast of each Goal Event not yet past, or of one: what the athlete could likely do today and on the day if the plan goes as planned, each a range of times with the likely middle, how sure TrainWise is, how likely each Target is, what it rests on, what holds it back, what would most help, and how it stood at the end of each of the last 12 weeks. Its whatToWorkOn is the Training Engine’s judgement, as the app’s What to work on shows it: strongPoint, what most helps towards the Goal Event (“Going well”), limiter, the one thing holding its Forecast back most (“Holds you back most”), each a code with its numbers or null, and whatWouldHelp the limiter; or, with judged false, waitingFor: the weeks of the plan judged so far against weeksNeeded, whether a long session has heart rate, and whether the Forecast has a range. Name the Limiter first when asked what holds a Goal Event back, and call it what holds it back most, never a weakness. Use these numbers; never work out a forecast of your own.',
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
          const today = await todayAt(athlete, now)
          const tests = thresholdTestsWaiting(await proposalsOf(athlete))
          // As the app shows a Race Week under pain: no stretch Target, so nothing nudges towards a faster time.
          const underPain = new Set(
            (await lastPageOf(athlete, { raceWeeks: true })).raceWeeks
              .filter(({ confirm }) => confirm !== null)
              .map(({ goalEventId: each }) => each)
          )
          return forecasts.map(
            ({ goalEventId: id, day, forecast, history }) => {
              const found = events.get(id)
              const event =
                found !== undefined && underPain.has(id)
                  ? { ...found, stretchTarget: null }
                  : found
              const ranges =
                forecast.kind === 'range'
                  ? [forecast.today, forecast.onTheDay]
                  : []
              // One clock for every time of a Forecast, as the app writes them.
              const clock = raceClockOf([
                ...ranges.flatMap((range) => [
                  range.fastestSeconds,
                  range.slowestSeconds,
                ]),
                ...targetTimes(event?.minimumTarget, event?.stretchTarget),
              ])
              const range = (each: Parameters<typeof raceRange>[0] | null) =>
                each === null ? null : raceRange(each, clock)
              return {
                goalEvent:
                  event === undefined
                    ? { id }
                    : goalEventShown(event, today, clock),
                workedOutOn: shownDay(day, today),
                kind: forecast.kind,
                confidence: forecast.confidence,
                ...(forecast.kind === 'range'
                  ? {
                      today: range(forecast.today),
                      onTheDay: range(forecast.onTheDay),
                      targets: forecast.targets
                        .filter(
                          ({ which }) =>
                            which !== 'stretch' || !underPain.has(id)
                        )
                        .map((each) => ({
                          which: each.which,
                          outlook: each.outlook,
                        })),
                    }
                  : {}),
                factors: factorsShown(forecast.factors),
                gaps: forecast.gaps,
                improvements: forecast.improvements.map((each) => {
                  const proposal =
                    each.code === 'refresh-threshold'
                      ? tests.get(String(each.params.sport))
                      : undefined
                  return proposal === undefined ? each : { ...each, proposal }
                }),
                whatToWorkOn: whatToWorkOnShown(forecast.judgement, today),
                history: historyShown(history, today, HISTORY_WEEKS),
              }
            }
          )
        })
      ),
  }),
  betaZodTool({
    name: 'waiting_proposals',
    description:
      'The Proposals waiting for the athlete to accept them: why each is made, and each Workout it changes, before by ID and day and after in full.',
    inputSchema: z.object({}),
    run: async () =>
      json(
        await asAthlete(async (athlete) => {
          const current = await currentSeasonPlanOf(athlete)
          return proposalsShown(
            athlete.athleteId,
            await proposalsOf(athlete),
            current === null ? [] : keyedWorkoutsOf(current.plan),
            await todayAt(athlete, now)
          )
        })
      ),
  }),
  betaZodTool({
    name: 'workout_options',
    description:
      'The ways the Training Engine has checked to change one Workout from today to the end of next Week: move it, swap it with another, shorten it or make it easier. Today’s Workout can only move to a later day, and only while nothing today is done. Each says what it would become and the rules it would break, none when it is offered. With outOfInterruption, it also gives the Interruptions, the athlete’s time off, that cover that day, and checks every option as if that day were taken out of them.',
    inputSchema: z.object({
      workoutId: WorkoutId,
      outOfInterruption: Day.optional().describe(
        'Only once the athlete has said they can train on this day although it is inside their time off, never on your own.'
      ),
    }),
    run: async ({ workoutId, outOfInterruption }) =>
      json(
        await asAthlete(async (athlete) => {
          const options = (
            await workoutOptionsOf(athlete, now, outOfInterruption)
          ).find(({ key }) => workoutIdOf(athlete.athleteId, key) === workoutId)
          const today = await todayAt(athlete, now)
          const shown = (options?.options ?? []).map((option) => ({
            kind: option.kind,
            date: shownDay(option.workout.date, today),
            swapWith:
              option.swapWith === null
                ? null
                : workoutIdOf(athlete.athleteId, option.swapWith),
            workout: workoutShown(option.workout, today),
            week: {
              trainingLoad: plannedLoad(option.week.trainingLoad),
              minutes: minutes(option.week.minutes),
            },
            breaks: breaksShown(option.violations, today),
          }))
          if (outOfInterruption === undefined) return shown
          const day = outOfInterruption
          return {
            interruptions: (await interruptionsOf(athlete))
              .filter(
                ({ startsOn, endsOn }) =>
                  startsOn <= day && (endsOn === null || day <= endsOn)
              )
              .map(({ type, startsOn, endsOn, restriction }) => ({
                type,
                startsOn: shownDay(startsOn, today),
                endsOn: endsOn === null ? null : shownDay(endsOn, today),
                restriction,
              })),
            options: shown,
          }
        })
      ),
  }),
  betaZodTool({
    name: 'propose_workout_option',
    description:
      'Drafts a Proposal from one Workout Option that workout_options offered, so it waits for the athlete to accept it in the app. Name the option by its Workout, kind, day and, for a swap, the other Workout. With outOfInterruption, accepting it also takes that day out of every Interruption covering it, shortening the time off or splitting it in two; only for an option workout_options offered with the same day as outOfInterruption.',
    inputSchema: z.object({
      workoutId: WorkoutId,
      kind: z.enum(['move', 'swap', 'shorten', 'ease']),
      date: Day,
      swapWith: WorkoutId.nullable(),
      outOfInterruption: z.boolean().optional(),
    }),
    run: async (chosen) => {
      const proposalId = draftIdOf(turnId, 'propose_workout_option', chosen)
      const answer = await asAthlete((athlete) =>
        chooseWorkoutOptionAt(
          athlete,
          { proposalId, ...chosen, byCoach: true },
          now
        )
      )
      if (answer.status !== 'accepted')
        return json({ drafted: false, reason: answer.reason })
      drafted({ type: 'proposal', proposalId })
      return json({
        drafted: true,
        proposalId,
        waits: 'for the athlete to accept it in the app',
      })
    },
  }),
  betaZodTool({
    name: 'hevy_exercises',
    description: `Searches the athlete’s exercise list in Hevy, its built-in exercises and the ones they made themselves, by name, forgiving of word order and spelling, narrowed by Hevy’s muscle group or equipment when given; at most ${MOST_FOUND}, best first. Each found one says whether it is in TrainWise’s catalogue, under that key; else which catalogue Exercise the Training Engine would size its sets, reps and rest from, and whether it needs a gym; or that it is no strength exercise, such as a cardio machine, which a strength Workout cannot hold. listed false means TrainWise has no copy of their list, such as for an athlete without Hevy, who has only the catalogue. asked true means a fresh copy was asked of Hevy, since this one is old or found nothing; it is there within a minute or so. athleteLikes and athleteAvoids name every exercise the athlete marked in the app, found or not: the Training Engine puts the ones they like in their strength sessions and never plans the ones they avoid, so never offer one they avoid.`,
    inputSchema: z.object({
      query: z.string().trim().max(100).describe('Words of its name.'),
      muscleGroup: z.enum(MUSCLE_GROUPS).optional(),
      equipment: z.enum(EQUIPMENT).optional(),
    }),
    run: async (search) =>
      json(
        await asAthlete(async (athlete) => {
          const found = await searchExerciseListOf(
            athlete,
            search,
            MOST_FOUND,
            now
          )
          const marks = await exerciseMarksOf(athlete)
          const markOf = new Map(
            marks.map(({ hevyTemplateId, mark }) => [hevyTemplateId, mark])
          )
          // Kept while Hevy is disconnected, but planning nothing, so not shown.
          const used = marks.filter(({ inUse }) => inUse)
          const titles = (kind: 'like' | 'avoid') =>
            used.flatMap(({ mark, title }) => (mark === kind ? [title] : []))
          const marked =
            used.length === 0
              ? {}
              : { athleteLikes: titles('like'), athleteAvoids: titles('avoid') }
          return found.listed
            ? {
                listed: true,
                exercises: found.exercises.map((each) =>
                  foundShown(each, markOf)
                ),
                ...marked,
                asked: found.asked,
              }
            : { listed: false, asked: found.asked }
        })
      ),
  }),
  betaZodTool({
    name: 'propose_exercise_change',
    description: `Drafts a Proposal changing the Exercises of one strength Workout, so it waits for the athlete to accept it in the app: swap one for another, add or take some out, each new one from the catalogue or, by its ID, from the athlete’s Hevy list as the hevy_exercises tool finds it. The Training Engine sets the sets, reps, rest and weight of each new one, sizing one from Hevy it has no rule for from its closest catalogue Exercise, and the Workout keeps its day, minutes and Training Load; Exercises it keeps stay as planned. Name the ones to swap or take out by the keys the workout tool shows. It refuses an Exercise that needs a gym the athlete lacks, one from Hevy that is no strength exercise, one listed twice, none left or more than ${MOST_EXERCISES}, and answers which. Accepting it changes that one Workout, and its routine in Hevy where they use it.`,
    inputSchema: z.object({
      workoutId: WorkoutId,
      replace: z
        .array(z.object({ from: HeldExercise, to: ChosenExercise }))
        .max(MOST_EXERCISES),
      add: z.array(ChosenExercise).max(MOST_EXERCISES),
      remove: z.array(HeldExercise).max(MOST_EXERCISES),
    }),
    run: async ({ workoutId, ...asked }) => {
      const proposalId = draftIdOf(turnId, 'propose_exercise_change', {
        workoutId,
        ...asked,
      })
      const answer = await asAthlete(async (athlete) => {
        const chosen = [...asked.replace.map(({ to }) => to), ...asked.add]
        const listed = await listedExercisesOf(
          athlete,
          chosen.flatMap((each) =>
            typeof each === 'string' ? [] : [each.hevyExerciseId]
          )
        )
        const resolve = (each: z.infer<typeof ChosenExercise>) => {
          if (typeof each === 'string') return each
          const found = listed.find(({ id }) => id === each.hevyExerciseId)
          return found === undefined ? undefined : listedOf(found)
        }
        const missing = chosen.find((each) => resolve(each) === undefined)
        if (missing !== undefined && typeof missing !== 'string')
          return {
            status: 'not in the athlete’s Hevy list',
            hevyExerciseId: missing.hevyExerciseId,
          } as const
        return draftExerciseChangeAt(
          athlete,
          {
            proposalId,
            workoutId,
            change: {
              replace: asked.replace.map(({ from, to }) => ({
                from,
                to: resolve(to)!,
              })),
              add: asked.add.map((each) => resolve(each)!),
              remove: asked.remove,
            },
          },
          now
        )
      })
      if (answer.status === 'not in the athlete’s Hevy list')
        return json({ drafted: false, reason: answer })
      if (answer.status === 'refused')
        return json({ drafted: false, reason: answer.refusal })
      if (answer.status !== 'drafted')
        return json({ drafted: false, reason: answer.reason })
      drafted({ type: 'proposal', proposalId })
      return json({
        drafted: true,
        proposalId,
        waits: 'for the athlete to accept it in the app',
      })
    },
  }),
  betaZodTool({
    name: 'explore_scenario',
    description:
      'Explores a what-if on a copy of the approved Season Plan, which stays as it is: the Training Engine plans the season with the change and compares it with the plan as it is. Answers each Week that would change from the one holding tomorrow, its Training Load and minutes in all and per Sport before and after, with the reasons the Training Engine recorded for its new Week; every other Week stays as it is. For each Goal Event ahead, Fitness, Fatigue and Form the morning of it and its Forecast, a range of times with how sure TrainWise is, on the plan as it is, before, and with the change, after. Then the trade-offs the change makes that the plan as it is does not, and whether propose_scenario can make it a Proposal, or why not. When the Training Engine cannot plan it, it answers why, with the rules it would break.',
    inputSchema: WhatIf,
    run: async ({ change }) =>
      json(
        await asAthlete(async (athlete) => {
          const explored = await exploreScenario(athlete, change, now)
          const today = await todayAt(athlete, now)
          if (explored.status === 'refused')
            return {
              explored: false,
              reason: explored.reason,
              breaks: breaksShown(explored.violations, today),
            }
          const events = new Map(
            (await goalEventsOf(athlete)).map((event) => [event.id, event])
          )
          const { proposal } = explored
          return {
            explored: true,
            changedWeeks: explored.weeks
              .filter(({ changed }) => changed)
              .map(({ startsOn, before, after, reasons }) => ({
                startsOn: shownDay(startsOn, today),
                before: totalsShown(before),
                after: totalsShown(after),
                reasons,
              })),
            goalEvents: explored.goalEvents.map(
              ({ goalEventId, before, after }) => {
                const event = events.get(goalEventId)
                const clock = raceClockOf([
                  ...[
                    ...rangesOf(before.forecast),
                    ...rangesOf(after.forecast),
                  ].flatMap((range) => [
                    range.fastestSeconds,
                    range.slowestSeconds,
                  ]),
                  ...targetTimes(event?.minimumTarget, event?.stretchTarget),
                ])
                return {
                  goalEvent:
                    event === undefined
                      ? { id: goalEventId }
                      : goalEventShown(event, today, clock),
                  before: outlookOf(before, clock),
                  after: outlookOf(after, clock),
                }
              }
            ),
            tradeOffs: explored.tradeOffs,
            proposal:
              proposal.status === 'possible'
                ? { possible: true }
                : {
                    possible: false,
                    reason: proposal.reason,
                    breaks: breaksShown(proposal.violations, today),
                  },
          }
        })
      ),
  }),
  betaZodTool({
    name: 'propose_scenario',
    description:
      'Drafts a Proposal from a what-if that explore_scenario said can be one, so it waits for the athlete to accept it in the app, and accepting it makes the plan the what-if showed. It changes only Workouts, never a setting such as a Goal Event’s Priority, their Availability or their time off, so never say it does. It explores the change again from the plan as it is now, so name the same change.',
    inputSchema: WhatIf,
    run: async ({ change }) => {
      const proposalId = draftIdOf(turnId, 'propose_scenario', change)
      const answer = await asAthlete((athlete) =>
        proposeScenarioAt(athlete, { id: proposalId, change }, now)
      )
      if (answer.status !== 'accepted')
        return json({ drafted: false, reason: answer.reason })
      drafted({ type: 'proposal', proposalId })
      return json({
        drafted: true,
        proposalId,
        waits: 'for the athlete to accept it in the app',
      })
    },
  }),
  betaZodTool({
    name: 'show_card',
    description:
      'Shows the athlete a card of their own data below the first paragraph of your answer, drawn from what a tool answered in this turn, so they see its shape at a glance: week, a Week planned against done, from the week tool; workout, one Activity against the Workout it carried out, from the activities tool; readiness, today’s Readiness and each part against their usual range, from the condition tool; forecast, a Goal Event’s Forecast range with its Targets, from the forecast tool. Call it after that tool, at most once, and only when the answer is about that data. A tap on the card opens the screen it shows. Never for an answer about pain, illness or a warning sign.',
    inputSchema: z.object({
      card: z.enum(['week', 'workout', 'readiness', 'forecast']),
      day: Day.optional().describe(
        'For week, a day of the Week, as the week tool was asked; today’s Week when none is given.'
      ),
      activityId: z
        .uuid()
        .optional()
        .describe(
          'For workout, the Activity’s ID, as the activities tool gives it.'
        ),
      goalEventId: z
        .uuid()
        .optional()
        .describe(
          'For forecast, the Goal Event’s ID, as the forecast tool gives it.'
        ),
    }),
    run: async (asked) => {
      // A pain answer stays words, with its Pain Report, so nothing on screen reads as training on.
      if (seen().some(({ name }) => name === 'report_pain'))
        return json({
          shown: false,
          reason: 'an answer about pain shows no card',
        })
      const card = cardFrom(asked, seen())
      if (card === null)
        return json({ shown: false, reason: READ_FIRST[asked.card] })
      drafted({ type: 'card', card })
      return json({ shown: true, card })
    },
  }),
  betaZodTool({
    name: 'report_pain',
    description:
      'Drafts a Pain Report from what the athlete said hurts, for them to check and confirm with a tap in the app. Nothing is reported, kept or changed until they confirm it; then TrainWise’s safety rule keeps it and offers a Proposal easing the coming days as far as the Training Engine’s Restriction asks.',
    inputSchema: z.object({
      area: PainArea,
      severity: PainSeverity,
      changesMovement: z
        .boolean()
        .describe('Whether it changes how they move, such as a limp.'),
    }),
    // Kept only with the turn: the Athlete's tap sends it as reportPain with this ID, so nothing is kept on the Coach's word.
    run: async (report) => {
      const draft = { id: draftIdOf(turnId, 'report_pain', report), ...report }
      drafted({ type: 'pain', draft })
      return json({
        drafted: true,
        draft,
        reported: false,
        waits: 'for the athlete to confirm it in the app',
      })
    },
  }),
  betaZodTool({
    name: 'draft_time_off',
    description:
      'Drafts time off that is not medical, for the athlete to check and add with a tap in the app: a holiday, travel, a busy period, or gear out of use, such as a bike in for repair. stillPossible names the Sports Still Possible on its days, only from the running and cycling they chose to train, such as running while their bike is in for repair; none means no training. The Training Engine then plans only those Sports on its days, one session a day unless only gear is out, and lets each grow at most 10% over its busiest recent Week, dropping what does not fit rather than moving it. Nothing is added or changed until they add it; then TrainWise drafts their plan again for them to accept.',
    inputSchema: z
      .object({
        type: z.enum(['holiday', 'travel', 'busy', 'gear']),
        startsOn: Day,
        endsOn: Day.describe('Its last day, as YYYY-MM-DD.'),
        stillPossible: z.array(z.enum(['running', 'cycling'])).max(2),
      })
      .refine(({ startsOn, endsOn }) => startsOn <= endsOn, {
        message: 'endsOn is before startsOn',
        path: ['endsOn'],
        when: bothDays,
      }),
    // Kept only with the turn: the Athlete's tap sends it as addInterruption with this ID, so nothing is kept on the Coach's word.
    run: async (asked) =>
      json(
        await asAthlete(async (athlete) => {
          if (asked.endsOn < (await todayAt(athlete, now)))
            return { drafted: false, reason: 'it is already over' }
          // Before they first choose, the Training Engine works their Sports out, and plans only those of the named ones.
          const chosen = (await chosenSportsOf(athlete))?.sports
          // In the order TrainWise keeps them, so a repeated draft names the same time off.
          const stillPossible = (['running', 'cycling'] as const).filter(
            (sport) => asked.stillPossible.includes(sport)
          )
          const other = stillPossible.find(
            (sport) => chosen !== undefined && !chosen.includes(sport)
          )
          if (other !== undefined)
            return {
              drafted: false,
              reason: `${other} is not one of the Sports they chose to train`,
            }
          const timeOff = { ...asked, stillPossible }
          const draft = {
            id: draftIdOf(turnId, 'draft_time_off', timeOff),
            ...timeOff,
            restriction: null,
            easeBack: false,
          }
          drafted({ type: 'timeOff', draft })
          return {
            drafted: true,
            draft,
            added: false,
            waits: 'for the athlete to add it in the app',
          }
        })
      ),
  }),
]
