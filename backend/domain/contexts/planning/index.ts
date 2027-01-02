import { v5 as uuidv5 } from 'uuid'
import { errorIdentity, type ProposeScenario } from '@repo/contracts'
import {
  addInterruption,
  availabilityOf,
  chosenSportsOf,
  coachSettingsOf,
  currentAthlete,
  interruptionsOf,
  type MirroredThresholds,
  proposalsOffAtOf,
  setAvailability,
  takeDayOutOfInterruption,
  thresholdsOf,
  timeZoneOf,
} from '@/domain/contexts/athletes'
import {
  missedWorkoutsOf,
  noteMissedWorkout,
  trainedOn,
  trainingLoadDoneBetween,
  workoutDoneOn,
  workoutsDoneBetween,
  REPLACES_WITHIN_DAYS,
} from '@/domain/contexts/training'
import {
  ACCEPTED,
  AVAILABILITY_PART,
  type CommandHandlers,
  interruptionPart,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'
import type {
  CheckInInput,
  ExerciseChange,
  Readiness,
  Judgement,
  Reason,
  ResultRange,
  ScenarioChange,
  SeasonPlan,
} from '@/domain/engine'
import { messageIdFor, recordMessage } from '@/domain/outbox'
import { log } from '@/domain/platform/log'
import {
  forecasts,
  goalEvents,
  keptWeeks,
  painReports,
  proposalAnswers,
  proposals,
  seasonPlanApprovals,
  seasonPlanDeclines,
  seasonPlanVersions,
  thresholdProposalAnswers,
  exerciseChanges,
  exerciseMarks,
} from './adapters/tables'

import type {
  GoalEventPorts,
  ProposalPorts,
  SeasonPlanPorts,
  ApprovalPorts,
  ThresholdProposalPorts,
} from './app/ports'
import * as easierDayCases from './app/easier-day'
import type { EasierDayOffered } from './app/easier-day'
import * as forecastCases from './app/forecasts'
import * as useCases from './app/goal-events'
import * as keptWeekCases from './app/kept-weeks'
import * as missedCases from './app/missed-workouts'
import * as moreAvailabilityCases from './app/more-availability'
import type { MoreAvailabilityOffered } from './app/more-availability'
import type { MissedWorkoutsAnswered } from './app/missed-workouts'
import * as painCases from './app/pain'
import type { PainEased } from './app/pain'
import * as proposalCases from './app/proposals'
import type {
  ProposalDrafted,
  TestRaceToday,
  TestWorkoutToday,
  WaitingProposal,
} from './app/proposals'
import * as seasonPlans from './app/season-plans'
import { type InputChange, inputChanges } from './domain/input-changes'
import * as thresholdProposalCases from './app/threshold-proposals'
import * as thresholdTestCases from './app/threshold-test'
import type { ThresholdTestsOffered } from './app/threshold-test'
import * as raceRecoveryCases from './app/race-recovery'
import type { RecoveryOffered } from './app/race-recovery'
import * as raceWeekCases from './app/race-weeks'
import * as scenarioCases from './app/scenarios'
import type { ScenarioPorts } from './app/scenarios'
import * as exerciseChangeCases from './app/exercise-changes'
import * as exerciseEditCases from './app/exercise-edits'
import * as exerciseMarkCases from './app/exercise-marks'
import { postgresAthletesExerciseMarks } from './adapters/exercise-marks-postgres'
import type { ExerciseMark } from './domain/exercise-marks'
import { postgresAthletesExerciseChanges } from './adapters/exercise-changes-postgres'
import {
  type ExerciseChange as AthletesExerciseChange,
  withExerciseChanges,
} from './domain/exercise-changes'
import * as workoutOptionCases from './app/workout-options'
import type { ChosenOption } from './app/workout-options'
import type { RedraftSkipped } from './app/season-plans'
import {
  forecastSourcesOf,
  heldGoalEventsOf,
  postgresAthletesForecasts,
} from './adapters/forecasts-postgres'
import { postgresAthletesKeptWeeks } from './adapters/kept-weeks-postgres'
import { planInputOf } from './adapters/plan-input'
import { postgresAthletesPainReports } from './adapters/pain-postgres'
import { postgresAthletesGoalEvents } from './adapters/postgres'
import { postgresAthletesProposals } from './adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from './adapters/season-plans-postgres'
import {
  postgresAthletesThresholdAnswers,
  thresholdsInputOf,
} from './adapters/threshold-proposals-postgres'
import type { KeptWeek } from './domain/kept-week'
import { weekOf } from './domain/forecast'
import {
  type WeeklyReview,
  weeklyReviewOf as reviewOf,
} from './domain/weekly-review'
import type { PainArea, PainSeverity } from './domain/pain'
import {
  type GoalEventForecast,
  forecastsOf as storedForecastsOf,
  latestTodayRangesOf,
} from './queries/forecasts'
import {
  type GoalEventOfRange,
  goalEventsForecastBetween,
  type ProposalOfRange,
  proposalsDraftedBetween,
  type ThresholdAnswerOfRange,
  thresholdAnswersBetween,
} from './queries/export'
import { keptWeeksOf } from './queries/kept-weeks'
import { racesOf } from './queries/races'
import {
  currentSeasonPlanOf as currentVersionOf,
  seasonPlanWithPastOf,
} from './queries/season-plans'
import {
  daysPlannedBetween,
  engineWorkoutsOn,
  workoutsPlannedBetween,
} from './queries/workouts'
import {
  easierDayIdOf,
  moreAvailabilityIdOf,
  thresholdTestIdOf,
  type WorkoutChange,
} from './domain/proposal'
import { thresholdProposalIdOf } from './domain/threshold-proposal'
import { workoutIdOf } from './domain/workouts'
import {
  daysBefore,
  refused,
  type SeasonPlanAnswer,
  todayFor,
} from './domain/season-plan'

/** Why the local flows' Command left today as it was, said to the person running them. */
const TEST_WORKOUT_REFUSALS: Record<
  Exclude<TestWorkoutToday, 'planned'>,
  string
> = {
  'no season plan': 'Approve a Season Plan first.',
  'draft waiting': 'A Draft waits. Approve it on Plan first.',
  'no run or ride': 'TrainWise found no run or ride to move to today.',
  'today outside the plan': 'Today falls outside the Season Plan.',
}

export type {
  Answer,
  GoalEvent,
  GoalEventRefusal,
  GoalEventSport,
  Priority,
  Target,
  TimeTarget,
} from './domain/goal-event'
export type {
  SeasonPlanAnswer,
  SeasonPlanRefusal,
  SeasonPlanVersion,
} from './domain/season-plan'
export type { ProposalDrafted } from './app/proposals'
export type { MissedWorkoutsAnswered } from './app/missed-workouts'
export type { EasierDayOffered } from './app/easier-day'
export type { PainEased } from './app/pain'
export type { PainArea, PainSeverity } from './domain/pain'
export { proposalIdOf as painProposalIdOf } from './domain/pain'
export type { Proposal, WorkoutChange } from './domain/proposal'
export { athletesWithGoalEventsFrom, goalEventsOf } from './queries/goal-events'
export { type PlanStanding, planStandingOf } from './queries/plan-standing'
export {
  goalEventDatesFrom,
  type ProposalAnswered,
  proposalAnswersOf,
  proposalReasonsOf,
  type ProposalStanding,
  proposalStandingsOf,
  type Reasoned,
  type VersionStanding,
  versionStandingsOf,
  versionTradeOffsOf,
} from './queries/support'
export { weekOf } from './domain/forecast'
export { racesOf } from './queries/races'
export type { RaceOfGoalEvent } from './domain/goal-event'
export type { RecoveryOffered } from './app/race-recovery'
export type { ForecastWeek, GoalEventForecast } from './queries/forecasts'
export { type KeptWeek, KEPT_SHARE, shareDone } from './domain/kept-week'
export { judgedWeekOf, keptWeeksOf } from './queries/kept-weeks'
export type { ForecastMove, PhaseForecast } from './domain/phase-forecast'
export type { WeeklyReview } from './domain/weekly-review'

/** The Athlete's today at `at`, now unless given, in the time zone their phone last sent. */
export const todayOf = async (
  athlete: AthleteScope,
  at: Date = new Date()
): Promise<string> => todayFor(at, await timeZoneOf(athlete))
export type { WaitingProposal } from './app/proposals'
export type { ThresholdProposal } from './domain/threshold-proposal'
export type { KeyedOption, OptionsOfWorkout } from './app/workout-options'
export type { KeyedRaceWeek } from './app/race-weeks'
export type {
  ScenarioExplored,
  ScenarioProposal,
  ScenarioRefused,
} from './app/scenarios'
export type {
  GoalEventOutlook,
  ScenarioGoalEvent,
  ScenarioWeek,
  WeekTotals,
} from './domain/scenario'
export type { InputChange } from './domain/input-changes'
export {
  currentSeasonPlanOf,
  type DraftNow,
  seasonPlanWithPastOf,
  type SeasonPlansNow,
  seasonPlansOf,
  whyPlanStays,
} from './queries/season-plans'
export {
  athletesWithApprovedPlans,
  workoutsPlannedBetween,
} from './queries/workouts'
export {
  type ApprovedThreshold,
  thresholdsApprovedSince,
} from './queries/threshold-answers'
export {
  type KeyedWorkout,
  keyedWorkoutsOf,
  plannedDaysOf,
  workoutIdOf,
} from './domain/workouts'

/**
 * Works out each Goal Event's Forecast today and keeps it as this week's, and
 * deletes those of any Goal Event past; given `weeksBefore`, also on the
 * same weekday of as many weeks before, as seeding does for a history.
 */
export const updateForecasts = (
  athlete: AthleteScope,
  options?: { readonly weeksBefore?: number }
): Promise<number> =>
  forecastCases.updateForecasts(
    {
      forecasts: postgresAthletesForecasts(athlete),
      goalEvents: () => heldGoalEventsOf(athlete),
      today: () => todayOf(athlete),
      sourcesFor: forecastSourcesOf(athlete),
    },
    options
  )

/**
 * Judges every Week closed since the last one judged, as of `at`, now
 * unless given, and keeps each judgement for good. Each Week judged as it
 * closed records a `week closed` message, whose ID, made from the Athlete
 * and the Week, the jobs Worker sends PostHog as the event's own. Answers
 * the Weeks judged.
 */
export const closeWeeks = (
  athlete: AthleteScope,
  at: Date = new Date()
): Promise<KeptWeek[]> =>
  keptWeekCases.closeWeeks({
    keptWeeks: postgresAthletesKeptWeeks(athlete),
    now: () => at,
    timeZone: () => timeZoneOf(athlete),
    daysPlanned: (from, until) => workoutsPlannedBetween(athlete, from, until),
    loadDone: (from, until) => trainingLoadDoneBetween(athlete, from, until),
    forecastsNow: async () =>
      latestTodayRangesOf(athlete, await todayOf(athlete, at)),
    interruptions: () => interruptionsOf(athlete),
    announce: async (weeks) => {
      for (const week of weeks)
        await recordMessage(athlete, {
          type: 'week closed',
          payload: { weekOf: week.weekOf },
          id: messageIdFor(`week-closed:${athlete.athleteId}:${week.weekOf}`),
        })
    },
  })

/**
 * Offers more Availability as a Proposal once the two Weeks judged last,
 * the newer among `closed`, were each done well over plan, as
 * app/more-availability.ts describes. Matching calls it after closing
 * Weeks, and `at` fixes today for tests. It runs in a savepoint and only
 * logs a failure, so it never fails the matching that called it.
 */
export const offerMoreAvailability = async (
  athlete: AthleteScope,
  closed: readonly KeptWeek[],
  at?: Date
): Promise<MoreAvailabilityOffered | null> => {
  if (closed.length === 0) return null
  try {
    return await athlete.tx.transaction((tx) => {
      const inner = { ...athlete, tx }
      const ports = proposalPortsFor(inner, at)
      return moreAvailabilityCases.offerMoreAvailability(
        {
          ...ports,
          preparesProposals: () => preparesProposals(inner),
          keptWeeks: () => keptWeeksOf(inner),
          minutesPlanned: async (monday) =>
            (await daysPlannedBetween(inner, monday, daysBefore(monday, -6)))
              .flatMap(({ workouts }) => workouts)
              .reduce(
                (sum, { workout }) =>
                  workout.kind === 'goal-event' ? sum : sum + workout.minutes,
                0
              ),
          loadsSince: async (from) =>
            [
              ...(await trainingLoadDoneBetween(
                inner,
                from,
                await ports.today()
              )),
            ].map(([day, trainingLoad]) => ({ day, trainingLoad })),
          idOf: (monday) => moreAvailabilityIdOf(athlete.athleteId, monday),
        },
        closed
      )
    })
  } catch (error) {
    log({
      service: 'jobs',
      event: 'more availability not offered',
      reason: errorIdentity(error),
    })
    return null
  }
}

/** What planning a test race today came to: the day and the range its Forecast gave on the day, or why it was refused. */
export type TestRacePlanned =
  | {
      readonly status: 'planned'
      readonly today: string
      /** The Goal Event raced: `id`, or the test race already today, which is raced once. */
      readonly goalEventId: string
      readonly onTheDay: ResultRange | null
    }
  | {
      readonly status: 'raced already'
      readonly today: string
      readonly goalEventId: string
    }
  | { readonly status: 'refused'; readonly message: string }

const TEST_RACE_NAME = 'E2E 10 km'

const TEST_RACE_REFUSALS: Record<Exclude<TestRaceToday, 'planned'>, string> = {
  'no season plan': TEST_WORKOUT_REFUSALS['no season plan'],
  'draft waiting': TEST_WORKOUT_REFUSALS['draft waiting'],
  'today outside the plan': TEST_WORKOUT_REFUSALS['today outside the plan'],
}

/**
 * Adds an A 10 km run today as Goal Event `id`, puts its race on today in
 * the approved Season Plan, works its Forecast out and sets its Targets
 * around it, so the app's race recap flow has a race whose result it can
 * set inside or outside the Forecast. Only the local API runs it.
 */
export const planTestRace = async (
  athlete: AthleteScope,
  id: string
): Promise<TestRacePlanned> => {
  const today = await todayOf(athlete)
  // Sent again on the same day, it keeps the race already run, so a flow run twice still has one race.
  const already = (await heldGoalEventsOf(athlete)).find(
    ({ name, date }) => name === TEST_RACE_NAME && date === today
  )
  if (already !== undefined)
    return { status: 'raced already', today, goalEventId: already.id }
  const race = {
    id,
    name: TEST_RACE_NAME,
    date: today,
    sport: 'running' as const,
    distanceMeters: 10_000,
    priority: 'A' as const,
    minimumTarget: { kind: 'finish' as const },
    stretchTarget: null,
  }
  const added = await useCases.addGoalEvent(portsFor(athlete), race, new Date())
  if (added.status !== 'accepted')
    return { status: 'refused', message: 'The test Goal Event was refused.' }
  const planned = await proposalCases.planTestRaceToday(
    proposalPortsFor(athlete),
    id,
    race
  )
  if (planned !== 'planned')
    return { status: 'refused', message: TEST_RACE_REFUSALS[planned] }
  await updateForecasts(athlete)
  const forecast = (await forecastsOf(athlete)).find(
    ({ goalEventId }) => goalEventId === id
  )?.forecast
  const onTheDay = forecast?.kind === 'range' ? forecast.onTheDay : null
  // A Target just slower than the likely time and a stretch one at the fast end, as an Athlete would set them.
  if (onTheDay !== null)
    await useCases.changeGoalEvent(
      portsFor(athlete),
      {
        ...race,
        minimumTarget: {
          kind: 'time',
          seconds: Math.ceil(onTheDay.likelySeconds / 60) * 60,
        },
        stretchTarget: {
          kind: 'time',
          seconds: Math.floor(onTheDay.fastestSeconds / 60) * 60,
        },
      },
      new Date()
    )
  return { status: 'planned', today, goalEventId: id, onTheDay }
}

/** Each Goal Event's latest stored Forecast, its weekly history and how the current Phase moved it, soonest Goal Event first, as the Update and the Coach read them; the Coach gives its turn's moment. */
export const forecastsOf = async (athlete: AthleteScope, at?: Date) =>
  storedForecastsOf(
    athlete,
    await todayOf(athlete, at),
    (await seasonPlanWithPastOf(athlete))?.plan.phases ?? []
  )

/**
 * The Weekly Review of the Week before this one, once it is judged, as an
 * Update's last page carries it, from the Forecasts, waiting Proposals and
 * current Season Plan that Update already read; null until then.
 */
export const weeklyReviewOf = async (
  athlete: AthleteScope,
  read: {
    readonly forecasts: readonly GoalEventForecast[]
    readonly waiting: readonly WaitingProposal[]
    readonly plan: SeasonPlan | null
  }
): Promise<WeeklyReview | null> => {
  const today = await todayOf(athlete)
  const monday = weekOf(today)
  return reviewOf({
    athleteId: athlete.athleteId,
    today,
    judged: await keptWeeksOf(athlete),
    phases: read.plan?.phases ?? [],
    forecasts: read.forecasts,
    ahead: await workoutsPlannedBetween(
      athlete,
      monday,
      daysBefore(monday, -6)
    ),
    // A Workout's key starts with its day.
    waiting: read.waiting.map(({ proposal, changes }) => ({
      id: proposal.id,
      days: changes.flatMap(({ before, after }) => [
        ...(before === null ? [] : [before.slice(0, 10)]),
        ...(after === null ? [] : [after.workout.date]),
      ]),
    })),
  })
}

export type {
  GoalEventOfRange,
  ProposalOfRange,
  ThresholdAnswerOfRange,
} from './queries/export'

/** A Week judged, with what its Weekly Review looked back on. */
export interface ReviewedWeek {
  readonly week: KeptWeek
  readonly phase: WeeklyReview['phase']
  readonly forecastMoves: WeeklyReview['forecasts']
}

/** What planning gives an Export of the Weeks from the Monday `from` to the Sunday `to`. */
export interface PlanningOfRange {
  readonly weeks: readonly ReviewedWeek[]
  readonly proposals: readonly ProposalOfRange[]
  readonly thresholdProposals: readonly ThresholdAnswerOfRange[]
  readonly goalEvents: readonly GoalEventOfRange[]
}

/**
 * Planning's part of the Athlete's Export, only read: each Week judged in
 * the range with its Weekly Review's look back, worked out by the same rule
 * as on its Monday against the current Season Plan's Phases, every Proposal
 * and Threshold Proposal answer of the range, and each Goal Event's Forecast
 * week by week. A Weekly Review's look ahead is left out, since it names
 * the Workouts and Proposals of a plan that has moved on since.
 */
export const planningOfRange = async (
  athlete: AthleteScope,
  from: string,
  to: string,
  timeZone: string | null
): Promise<PlanningOfRange> => {
  const judged = await keptWeeksOf(athlete)
  const phases = (await seasonPlanWithPastOf(athlete))?.plan.phases ?? []
  // From the week before, which the first Week's move compares with.
  const events = await goalEventsForecastBetween(
    athlete,
    daysBefore(from, 7),
    to
  )
  const weeks = judged
    .filter(({ weekOf: monday }) => from <= monday && monday <= to)
    .map((week) => {
      const review = reviewOf({
        athleteId: athlete.athleteId,
        today: daysBefore(week.weekOf, -7),
        judged: judged.filter(({ weekOf: monday }) => monday <= week.weekOf),
        phases,
        forecasts: events.map(({ id, forecasts: history }) => ({
          goalEventId: id,
          history,
        })),
        ahead: [],
        waiting: [],
      })
      return {
        week,
        phase: review?.phase ?? null,
        forecastMoves: review?.forecasts ?? [],
      }
    })
  return {
    weeks,
    proposals: await proposalsDraftedBetween(athlete, from, to, timeZone),
    thresholdProposals: await thresholdAnswersBetween(
      athlete,
      from,
      to,
      timeZone
    ),
    goalEvents: events
      .map((event) => ({
        ...event,
        forecasts: event.forecasts.filter(
          ({ weekOf: monday }) => from <= monday
        ),
      }))
      .filter(
        (event) =>
          (from <= event.date && event.date <= to) || event.forecasts.length > 0
      ),
  }
}

const portsFor = (athlete: AthleteScope): GoalEventPorts => ({
  goalEvents: postgresAthletesGoalEvents(athlete),
  now: () => new Date(),
})

// Every Version becomes current here, so what each one needs follows in its own transaction: unanswered pain offered again, the Workouts sent to the watch and matched again.
const approvingSeasonPlans = (athlete: AthleteScope) => {
  const stored = postgresAthletesSeasonPlans(athlete)
  return {
    ...stored,
    approve: async (id: string) => {
      await stored.approve(id)
      await easePainAgain(athlete)
      if ((await currentAthlete(athlete)).synthetic) return
      await recordMessage(athlete, { type: 'deliver workouts', payload: {} })
      await recordMessage(athlete, { type: 'match activities', payload: {} })
      // A Proposal answering a Missed Workout waits against one Version, so a new one answers them again.
      await recordMessage(athlete, {
        type: 'answer missed workouts',
        payload: { version: id },
      })
    },
  }
}

const seasonPlanPortsFor = (athlete: AthleteScope): SeasonPlanPorts => ({
  seasonPlans: approvingSeasonPlans(athlete),
  inputFor: planInputOf(athlete),
  now: () => new Date(),
  today: () => todayOf(athlete),
})

const approvalPortsFor = (athlete: AthleteScope): ApprovalPorts => ({
  ...seasonPlanPortsFor(athlete),
  daysPlanned: (from, until) => daysPlannedBetween(athlete, from, until),
  todayDone: async () => trainedOn(athlete, await todayOf(athlete)),
  daysDoneAfter: async (today) => {
    const [from, until] = [
      daysBefore(today, -1),
      daysBefore(today, -REPLACES_WITHIN_DAYS),
    ]
    const done = await workoutsDoneBetween(athlete, from, until)
    return (await daysPlannedBetween(athlete, from, until)).filter((day) =>
      day.workouts.some(({ key }) =>
        done.has(workoutIdOf(athlete.athleteId, key))
      )
    )
  },
})

/**
 * Drafts and approves a Season Plan as if the Athlete had done both on
 * `startsOn`, a day already past, so a Synthetic Athlete's season has Weeks
 * of the plan behind it to judge. A real Athlete's plan always starts when
 * they approve it.
 */
export const seedSeasonPlan = async (
  athlete: AthleteScope,
  { id, startsOn }: { readonly id: string; readonly startsOn: string }
): Promise<SeasonPlanAnswer> => {
  const at = new Date(`${startsOn}T12:00:00Z`)
  const ports: ApprovalPorts = {
    ...approvalPortsFor(athlete),
    now: () => at,
    today: async () => startsOn,
  }
  const drafted = await seasonPlans.draftSeasonPlan(ports, { id, startsOn })
  if (drafted.status !== 'accepted') return drafted
  return seasonPlans.approveSeasonPlan(ports, id)
}

/** What the plan leaves out after the Athlete declined a Draft: the declined Draft, and how the inputs now differ from the plan they kept. */
export interface NotPlanned {
  readonly draftId: string
  readonly declinedAt: Date
  readonly changes: readonly InputChange[]
}

/**
 * While a declined Draft stands, what the Athlete changed that their plan
 * does not train for, or null when nothing is left out, as when they undid
 * the change or a later Draft holds it.
 */
export const notPlannedOf = async (
  athlete: AthleteScope
): Promise<NotPlanned | null> => {
  const ports = seasonPlanPortsFor(athlete)
  const declined = await ports.seasonPlans.standingDecline()
  if (declined === null) return null
  const current = await ports.seasonPlans.current()
  if (current === null) return null
  const now = await seasonPlans.inputAt(ports, current.input.startsOn)
  if (now === null) return null
  const changes = inputChanges(current.input, now)
  return changes.length === 0
    ? null
    : { draftId: declined.id, declinedAt: declined.declinedAt, changes }
}

/** Drafts the Season Plan again after something it plans from changed, unless the newest Version already holds the change. */
export const redraftSeasonPlan = (
  athlete: AthleteScope,
  draft: { readonly id: string }
): Promise<SeasonPlanAnswer | RedraftSkipped> =>
  seasonPlans.redraftSeasonPlan(seasonPlanPortsFor(athlete), draft)

/**
 * Asks for the Season Plan to be drafted again when Activities stored or
 * removed from `from`, their first day where the Athlete was, may change the
 * history an approved Version was drafted from, with no Draft waiting, since
 * nothing else would bring them in. Answers whether it asked.
 */
export const redraftForHistory = async (
  athlete: AthleteScope,
  from: string
): Promise<boolean> => {
  if (
    !(await seasonPlans.historyMayHaveMoved(seasonPlanPortsFor(athlete), from))
  )
    return false
  // A UUIDv7, never one from messageIdFor, since a burst of these is drafted by its last, by ID order.
  await recordMessage(athlete, {
    type: 'season plan inputs changed',
    payload: {},
  })
  return true
}

// `at` fixes today to one moment, as a Coach turn does; otherwise each read takes the clock.
const proposalPortsFor = (athlete: AthleteScope, at?: Date): ProposalPorts => {
  const ports = seasonPlanPortsFor(athlete)
  const today = () => todayOf(athlete, at)
  return {
    ...ports,
    proposals: postgresAthletesProposals(athlete),
    today,
    todayDone: async () => workoutDoneOn(athlete, await today()),
    setHoursPerWeek: async (hoursPerWeek) => {
      const availability = await availabilityOf(athlete)
      if (availability === undefined)
        throw new Error('No Availability to raise.')
      const set = await setAvailability(athlete, {
        ...availability,
        hoursPerWeek,
      })
      if (set.outcome === 'refused')
        throw new Error(`Availability refused: ${set.reason}.`)
    },
    takeDayOutOfInterruption: (change) =>
      takeDayOutOfInterruption(athlete, change),
  }
}

/**
 * The Proposals the Athlete may still approve, as an Update carries them:
 * any that would only be refused is left out.
 */
export const proposalsOf = (athlete: AthleteScope) =>
  proposalCases.waitingProposals(proposalPortsFor(athlete))

/**
 * Drafts a Proposal against the current Season Plan, for what adapts the
 * plan on the server; the phone can only approve or decline one.
 */
export const draftProposal = (
  athlete: AthleteScope,
  draft: {
    readonly id: string
    readonly changes: readonly WorkoutChange[]
    readonly reasons: readonly Reason[]
  }
): Promise<ProposalDrafted> =>
  proposalCases.draftProposal(proposalPortsFor(athlete), draft)

/**
 * Offers an easier version of today as a Proposal when today's Readiness,
 * worked out afresh, says to go easier, and withdraws a waiting one once it
 * no longer holds. The Update's last page and a night arriving both call it,
 * right after working Readiness out. It runs in a savepoint and only logs a
 * failure, so it never fails the Update or the sync that called it.
 */
export const offerEasierDay = async (
  athlete: AthleteScope,
  readiness: Readiness
): Promise<EasierDayOffered | null> => {
  try {
    return await athlete.tx.transaction((tx) => {
      const inner = { ...athlete, tx }
      return easierDayCases.offerEasierDay(
        {
          ...proposalPortsFor(inner),
          preparesProposals: () => preparesProposals(inner),
          proposals: postgresAthletesProposals(inner),
        },
        {
          readiness,
          idOf: (versionId, judgement, drafted) =>
            easierDayIdOf(
              athlete.athleteId,
              readiness.day,
              versionId,
              judgement,
              drafted
            ),
        }
      )
    })
  } catch (error) {
    log({
      service: 'api',
      event: 'easier day not offered',
      reason: errorIdentity(error),
    })
    return null
  }
}

// In a savepoint that only logs a failure, so it never fails the Update that called it.
export const offerThresholdTests = async (
  athlete: AthleteScope,
  readiness: Judgement | null,
  at?: Date
): Promise<ThresholdTestsOffered | null> => {
  try {
    return await athlete.tx.transaction((tx) =>
      thresholdTestCases.offerThresholdTests(
        thresholdTestPortsFor({ ...athlete, tx }, at),
        readiness
      )
    )
  } catch (error) {
    log({
      service: 'api',
      event: 'threshold test not offered',
      reason: errorIdentity(error),
    })
    return null
  }
}

const thresholdTestPortsFor = (athlete: AthleteScope, at?: Date) => {
  const ports = proposalPortsFor(athlete, at)
  const inputOf = thresholdsInputOf(athlete)
  return {
    ...ports,
    preparesProposals: () => preparesProposals(athlete),
    proposals: postgresAthletesProposals(athlete),
    thresholdsInput: async (today: string) =>
      inputOf(today, await thresholdsOf(athlete)),
    thresholdAnswers: () => postgresAthletesThresholdAnswers(athlete).all(),
    timeZone: () => timeZoneOf(athlete),
    idOf: (sport: string, versionId: string, day: string) =>
      thresholdTestIdOf(athlete.athleteId, sport, versionId, day),
  }
}

// In a savepoint that only logs a failure, so it never undoes the approval that called it.
const easePainAgain = async (athlete: AthleteScope): Promise<void> => {
  try {
    await athlete.tx.transaction((tx) => {
      const inner = { ...athlete, tx }
      return painCases.easePainAgain({
        ...proposalPortsFor(inner),
        painReports: postgresAthletesPainReports(inner),
      })
    })
  } catch (error) {
    log({
      service: 'api',
      event: 'pain not eased again',
      reason: errorIdentity(error),
    })
  }
}

/**
 * Offers a Proposal recovering from each A or B Goal Event raced lately,
 * sized to how long the race took, as the jobs Worker does after the
 * Forecasts are worked out again, which every matching asks for. It runs
 * in a savepoint and only logs a failure, so it never undoes the Forecasts.
 */
export const offerRaceRecovery = async (
  athlete: AthleteScope,
  at?: Date
): Promise<RecoveryOffered[]> => {
  try {
    return await athlete.tx.transaction(async (tx) => {
      const inner = { ...athlete, tx }
      const ports = proposalPortsFor(inner, at)
      return raceRecoveryCases.offerRaceRecovery({
        ...ports,
        preparesProposals: () => preparesProposals(inner),
        races: async (from) => racesOf(inner, from, await ports.today()),
      })
    })
  } catch (error) {
    log({
      service: 'jobs',
      event: 'race recovery not offered',
      reason: errorIdentity(error),
    })
    return []
  }
}

/**
 * The Workout Options of each Workout from today, while nothing today is
 * done, to the end of next Week, as an Update carries them, each with the rules it would break.
 */
export const workoutOptionsOf = (
  athlete: AthleteScope,
  at?: Date,
  outOf?: string
) => workoutOptionCases.workoutOptions(proposalPortsFor(athlete, at), outOf)

/**
 * What an Update's last page carries from the current Season Plan: the
 * Workout Options and, when asked for, the Race Weeks, from one load of it.
 */
export const lastPageOf = (
  athlete: AthleteScope,
  wanted: { readonly raceWeeks: boolean }
) => raceWeekCases.lastPageOf(proposalPortsFor(athlete), wanted)

export { raceWeekNear } from './app/race-weeks'

const scenarioPortsFor = (athlete: AthleteScope, at?: Date): ScenarioPorts => ({
  ...proposalPortsFor(athlete, at),
  sourcesFor: forecastSourcesOf(athlete),
})

/**
 * Explores a what-if on a copy of the current Season Plan and compares it
 * with the plan as it is. It stores nothing, so asking again works it out
 * again; only `proposeScenario` makes one a Proposal.
 */
export const exploreScenario = (
  athlete: AthleteScope,
  change: ScenarioChange,
  at?: Date
) => scenarioCases.exploreScenario(scenarioPortsFor(athlete, at), change)

/** Drafts a Proposal from a Scenario, with today at `at`, as the Coach drafts within its turn, or now. */
export const proposeScenarioAt = async (
  athlete: AthleteScope,
  payload: ProposeScenario,
  at?: Date
) => {
  const proposed = await scenarioCases.proposeScenario(
    scenarioPortsFor(athlete, at),
    payload
  )
  if (proposed.status === 'drafted') return ACCEPTED
  const tooLarge =
    (proposed.status === 'not proposed' && proposed.reason === 'too-large') ||
    (proposed.status === 'not drafted' && proposed.reason === 'too large')
  return refused(tooLarge ? 'scenario too large' : 'scenario not proposed')
}

/** Drafts a Proposal from an offered Workout Option, with today at `at`, as the Coach drafts within its turn, or now. */
export const chooseWorkoutOptionAt = (
  athlete: AthleteScope,
  payload: ChosenOption,
  at?: Date
) =>
  workoutOptionCases.chooseWorkoutOption(
    proposalPortsFor(athlete, at),
    (key) => workoutIdOf(athlete.athleteId, key),
    payload,
    (reason) =>
      log({
        service: 'api',
        event: 'workout option not drafted',
        workoutId: payload.workoutId,
        reason,
      })
  )

// Fixed, so sending the same test Proposal again adds the same time off.
const TEST_TIME_OFF_NAMESPACE = '9b1f4c62-7a3e-4d08-b5c9-1e6a2f8d4c37'

/*
 * Approves a Version holding the travel just added and the plan as it is, as
 * if the Athlete had added it a while ago and accepted the Draft it made, so
 * accepting the move leaves no change unreflected and drafts nothing. Like the
 * other test plans it skips the engine, so only the local API runs it.
 */
const approveTestTimeOff = async (athlete: AthleteScope, id: string) => {
  const plans = postgresAthletesSeasonPlans(athlete)
  await plans.lock()
  const current = await plans.current()
  const now =
    current === null ? null : await planInputOf(athlete)(current.input.startsOn)
  if (current === null || now === null) return
  const versionId = uuidv5(`${id}:travel`, TEST_TIME_OFF_NAMESPACE)
  await plans.add({
    ...current,
    id: versionId,
    basedOnId: current.id,
    input: { ...current.input, interruptions: now.interruptions },
  })
  await plans.approve(versionId)
}

/**
 * Adds two days of travel from the day the first move the Training Engine
 * offers lands on, and drafts that move out of the time off, as the Coach
 * does once the Athlete says they can train then. Only the local API runs
 * it, so the app's end-to-end flows can walk such a Proposal.
 */
const draftTestTimeOffMove = async (
  athlete: AthleteScope,
  id: string
): Promise<{ readonly status: 'drafted' | 'not drafted' }> => {
  if ((await postgresAthletesProposals(athlete).find(id)) !== null)
    return { status: 'drafted' }
  const offered = (await workoutOptionsOf(athlete)).flatMap(
    ({ key, options }) =>
      options
        .filter(
          ({ kind, violations }) =>
            (kind === 'move' || kind === 'swap') && !violations.length
        )
        .map(({ kind, workout, swapWith }) => ({
          key,
          kind,
          date: workout.date,
          swapWith,
        }))
  )
  // On a weekday whose Week leaves no move clean, a swap lands a Workout on a day just the same.
  const move =
    offered.find(({ kind }) => kind === 'move') ?? offered.find(() => true)
  if (move === undefined) return { status: 'not drafted' }
  await addInterruption(athlete, {
    id: uuidv5(id, TEST_TIME_OFF_NAMESPACE),
    type: 'travel',
    startsOn: move.date,
    endsOn: daysBefore(move.date, -1),
    restriction: null,
    easeBack: false,
    stillPossible: [],
  })
  await approveTestTimeOff(athlete, id)
  const answer = await chooseWorkoutOptionAt(athlete, {
    proposalId: id,
    workoutId: workoutIdOf(athlete.athleteId, move.key),
    kind: move.kind,
    date: move.date,
    swapWith:
      move.swapWith === null
        ? null
        : workoutIdOf(athlete.athleteId, move.swapWith),
    outOfInterruption: true,
    byCoach: true,
  })
  return { status: answer.status === 'accepted' ? 'drafted' : 'not drafted' }
}

/**
 * Changes one strength Workout's Exercises as the Athlete's own change, at
 * once, checked again as the phone checked it, and asks for it to reach
 * Hevy. The caller reads the Exercise List and the Hevy Connection, which
 * the providers context keeps.
 */
export const changeWorkoutExercisesAt = (
  athlete: AthleteScope,
  payload: Parameters<typeof exerciseEditCases.changeWorkoutExercises>[1],
  changedAt: Date,
  providers: Pick<
    exerciseEditCases.ExerciseEditPorts,
    'listed' | 'hevyConnected'
  >
) =>
  exerciseEditCases.changeWorkoutExercises(
    {
      ...proposalPortsFor(athlete),
      ...providers,
      exerciseChanges: postgresAthletesExerciseChanges(athlete),
      idOf: (key) => workoutIdOf(athlete.athleteId, key),
      deliver: async () => {
        if ((await currentAthlete(athlete)).synthetic) return
        await recordMessage(athlete, { type: 'deliver workouts', payload: {} })
      },
    },
    payload,
    changedAt
  )

export type { AthletesExerciseChange, ExerciseMark }

/** Likes or avoids an exercise of the Athlete's Exercise List, or clears its mark, as the app's Command asks. */
export const markExerciseAt = (
  athlete: AthleteScope,
  payload: Parameters<typeof exerciseMarkCases.markExercise>[1],
  markedAt: Date,
  providers: Pick<
    exerciseMarkCases.ExerciseMarkPorts,
    'listed' | 'hevyConnected'
  >
) =>
  exerciseMarkCases.markExercise(
    {
      ...providers,
      marks: postgresAthletesExerciseMarks(athlete),
      strengthFocus: async () =>
        (await chosenSportsOf(athlete))?.strengthFocus ?? 'lower body',
    },
    payload,
    markedAt
  )

/** The exercises the Athlete likes and avoids, oldest first, those kept unused while Hevy is disconnected included. */
export const exerciseMarksOf = async (
  athlete: AthleteScope
): Promise<ExerciseMark[]> => {
  const marks = await postgresAthletesExerciseMarks(athlete).list()
  marks.sort((a, b) => a.markedAt.getTime() - b.markedAt.getTime())
  return marks
}

/** Puts the Athlete's exercise marks to use or keeps them unused, as Hevy connects and disconnects, in the transaction that changes the Connection. */
export const setExerciseMarksInUse = (athlete: AthleteScope, inUse: boolean) =>
  postgresAthletesExerciseMarks(athlete).setInUse(inUse)

/** The Athlete's own changes to strength Workouts as an Update carries them: a week back too, so a changed Workout done last week still shows what was done. */
export const exerciseChangesOf = async (
  athlete: AthleteScope
): Promise<AthletesExerciseChange[]> => {
  const from = daysBefore(await todayOf(athlete), 7)
  return (await postgresAthletesExerciseChanges(athlete).list())
    .filter(({ date }) => date >= from)
    .slice(-30)
}

/**
 * The current Season Plan with the Athlete's own changes to its strength
 * Workouts made, as Hevy and the Coach should see it, or null before they
 * approved any.
 */
export const currentSeasonPlanAsChangedOf = async (athlete: AthleteScope) => {
  const current = await currentVersionOf(athlete)
  if (current === null) return null
  const changes = await postgresAthletesExerciseChanges(athlete).list()
  return {
    ...current,
    plan: withExerciseChanges(current.plan, changes, (key) =>
      workoutIdOf(athlete.athleteId, key)
    ),
  }
}

/** Drafts a Proposal changing the Exercises of one strength Workout, for the Coach. */
export const draftExerciseChangeAt = (
  athlete: AthleteScope,
  payload: {
    readonly proposalId: string
    readonly workoutId: string
    readonly change: ExerciseChange
  },
  at?: Date
) =>
  exerciseChangeCases.draftExerciseChange(
    proposalPortsFor(athlete, at),
    (key) => workoutIdOf(athlete.athleteId, key),
    payload
  )

const preparesProposals = async (athlete: AthleteScope) =>
  (await coachSettingsOf(athlete)).prepareProposals

const thresholdProposalPortsFor = (
  athlete: AthleteScope,
  at?: Date
): ThresholdProposalPorts => {
  const ports = proposalPortsFor(athlete, at)
  const inputOf = thresholdsInputOf(athlete)
  return {
    answers: postgresAthletesThresholdAnswers(athlete),
    inputFor: async (today) => inputOf(today, await thresholdsOf(athlete)),
    currentPlan: async () => (await ports.seasonPlans.current())?.plan ?? null,
    today: ports.today,
    idOf: (likely) => thresholdProposalIdOf(athlete.athleteId, likely),
    proposalsOffSince: async () => {
      const offAt = await proposalsOffAtOf(athlete)
      return offAt === null ? null : todayFor(offAt, await timeZoneOf(athlete))
    },
  }
}

/**
 * Each Threshold that recent Activities show has likely moved, not answered
 * since its newest evidence, as an Update carries them, from the Thresholds
 * and current Season Plan the Update already read; `at` fixes today for tests.
 */
export const thresholdProposalsOf = (
  athlete: AthleteScope,
  read: {
    readonly thresholds: MirroredThresholds | undefined
    readonly currentPlan: SeasonPlan | null
  },
  at?: Date
) =>
  thresholdProposalCases.thresholdProposals({
    ...thresholdProposalPortsFor(athlete, at),
    inputFor: (today) => thresholdsInputOf(athlete)(today, read.thresholds),
    currentPlan: async () => read.currentPlan,
  })

/**
 * The safety rule for pain, and the only way in for it: the `reportPain`
 * Command, which also carries what the Coach heard once the Athlete confirms
 * it, "it hurt" to an Activity Question and soreness that hurts in a
 * Check-in all hand pain here. It keeps the report, on the
 * Athlete's own day when it was made, and offers a Proposal that eases the
 * coming days as the Training Engine's Restriction allows.
 */
export const reportPain = async (
  athlete: AthleteScope,
  report: {
    readonly id: string
    readonly area: PainArea
    readonly severity: PainSeverity
    readonly changesMovement: boolean
  },
  { createdAt, at }: { readonly createdAt: Date; readonly at?: Date }
): Promise<PainEased> => {
  const ports = proposalPortsFor(athlete, at)
  return painCases.reportPain(
    { ...ports, painReports: postgresAthletesPainReports(athlete) },
    { ...report, reportedOn: todayFor(createdAt, await timeZoneOf(athlete)) }
  )
}

/** Four weeks reach every earlier report the pain rule can carry on or count as lasting a week. */
const PAIN_HISTORY_DAYS = 28

/** The Athlete's Pain Reports of the last four weeks, for the phone to say what to do about new pain with no signal. */
export const recentPainReportsOf = async (athlete: AthleteScope) =>
  postgresAthletesPainReports(athlete).since(
    daysBefore(await todayOf(athlete), PAIN_HISTORY_DAYS)
  )

/**
 * What deciding a Check-in reads of the Athlete's `day` besides Readiness:
 * the approved plan's Workouts that day, the Interruptions and the Pain
 * Reports any Restriction of that day could come from.
 */
export const checkInDayOf = async (
  athlete: AthleteScope,
  day: string
): Promise<Omit<CheckInInput, 'readiness'>> => ({
  workouts: (await engineWorkoutsOn(athlete, day)).map(({ kind }) => ({
    kind,
  })),
  interruptions: (await interruptionsOf(athlete)).map(
    ({ id, type, startsOn, endsOn, restriction }) => ({
      id,
      type,
      startsOn,
      endsOn,
      restriction,
    })
  ),
  painReports: (
    await postgresAthletesPainReports(athlete).since(
      daysBefore(day, PAIN_HISTORY_DAYS)
    )
  ).map(({ id, reportedOn, area, severity, changesMovement }) => ({
    id,
    reportedOn,
    area,
    severity,
    changesMovement,
  })),
})

const missedWorkoutPortsFor = (athlete: AthleteScope) => ({
  ...proposalPortsFor(athlete),
  preparesProposals: () => preparesProposals(athlete),
  proposals: postgresAthletesProposals(athlete),
  missedWorkouts: async (from: string, until: string) =>
    (await missedWorkoutsOf(athlete, from)).filter(({ date }) => date <= until),
  noteMissed: (workoutId: string, reasons: readonly Reason[]) =>
    noteMissedWorkout(athlete, workoutId, reasons),
  workoutIdOf: (key: string) => workoutIdOf(athlete.athleteId, key),
})

/**
 * Answers the Missed Workouts of the Week holding `day` together, in one
 * Proposal whose ID the caller names, and withdraws a waiting one that no
 * longer answers them, as the jobs Worker does once a Workout is missed or
 * no longer missed.
 */
export const answerMissedWorkouts = (
  athlete: AthleteScope,
  answer: { readonly id: string; readonly day: string }
): Promise<MissedWorkoutsAnswered> =>
  missedCases.answerMissedWorkouts(missedWorkoutPortsFor(athlete), answer)

/** Answers again every Week with open Missed Workouts, as the jobs Worker does after any Version is approved. */
export const answerOpenMissedWorkouts = (
  athlete: AthleteScope,
  answer: { readonly id: string }
): Promise<MissedWorkoutsAnswered[]> =>
  missedCases.answerOpenMissedWorkouts(missedWorkoutPortsFor(athlete), answer)

/** The Commands this context owns, each answering in the Command's own transaction. */
export const planningCommands = {
  addGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.addGoalEvent(portsFor(athlete), payload, createdAt),
  changeGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.changeGoalEvent(portsFor(athlete), payload, createdAt),
  removeGoalEvent: (athlete, { id }) =>
    useCases.removeGoalEvent(portsFor(athlete), id),
  draftSeasonPlan: (athlete, payload) =>
    seasonPlans.draftSeasonPlan(seasonPlanPortsFor(athlete), payload),
  approveSeasonPlan: (athlete, { id }) =>
    seasonPlans.approveSeasonPlan(approvalPortsFor(athlete), id),
  declineSeasonPlan: (athlete, { id }) =>
    seasonPlans.declineSeasonPlan(seasonPlanPortsFor(athlete), id),
  approveProposal: async (athlete, { id }) => {
    const ports = proposalPortsFor(athlete)
    const also: string[] = []
    const answer = await proposalCases.approveProposal(
      {
        ...ports,
        setHoursPerWeek: async (hours) => {
          also.push(AVAILABILITY_PART)
          await ports.setHoursPerWeek(hours)
        },
        takeDayOutOfInterruption: async (change) => {
          also.push(interruptionPart(change.id))
          await ports.takeDayOutOfInterruption(change)
        },
      },
      id
    )
    return answer.status === 'accepted' && also.length > 0
      ? { ...answer, also }
      : answer
  },
  declineProposal: (athlete, { id }) =>
    proposalCases.declineProposal(proposalPortsFor(athlete), id),
  draftTestProposal: async (
    athlete,
    { id, exercises, timeOff, thresholdTest }
  ) => {
    const drafted = thresholdTest
      ? await thresholdTestCases.draftTestThresholdTest(
          thresholdTestPortsFor(athlete),
          id
        )
      : timeOff
        ? await draftTestTimeOffMove(athlete, id)
        : exercises
          ? await exerciseChangeCases.draftTestExerciseChange(
              proposalPortsFor(athlete),
              (key) => workoutIdOf(athlete.athleteId, key),
              id
            )
          : await proposalCases.draftTestProposal(proposalPortsFor(athlete), id)
    return drafted.status === 'drafted'
      ? { status: 'accepted' }
      : {
          status: 'refused',
          reason: 'test proposal not drafted',
          message: 'TrainWise found no change to propose to this plan.',
        }
  },
  planTestWorkoutToday: async (athlete, { id, hardOrLong }) => {
    const outcome = await proposalCases.planTestWorkoutToday(
      proposalPortsFor(athlete),
      id,
      hardOrLong
    )
    return outcome === 'planned'
      ? { status: 'accepted' }
      : {
          status: 'refused',
          reason: 'test workout not planned',
          message: TEST_WORKOUT_REFUSALS[outcome],
        }
  },
  // Judged at 91% or 58% of a made-up plan, so a Weekly Review shows whatever the Athlete trained; a Week already judged stays as it was.
  judgeTestWeek: async (athlete, { kept }) => {
    const lastMonday = daysBefore(weekOf(await todayOf(athlete)), 7)
    await postgresAthletesKeptWeeks(athlete).keep([
      {
        weekOf: lastMonday,
        kept,
        plannedLoad: 455,
        doneLoad: kept ? 412 : 264,
        forecasts: null,
      },
    ])
    return { status: 'accepted' }
  },
  chooseWorkoutOption: (athlete, payload) =>
    chooseWorkoutOptionAt(athlete, payload),
  applyWorkoutOption: (athlete, payload) =>
    workoutOptionCases.applyWorkoutOption(
      proposalPortsFor(athlete),
      (key) => workoutIdOf(athlete.athleteId, key),
      payload
    ),
  undoWorkoutChange: (athlete, payload) =>
    workoutOptionCases.undoWorkoutChange(proposalPortsFor(athlete), payload),
  proposeScenario: (athlete, payload) => proposeScenarioAt(athlete, payload),
  approveThresholdProposal: (athlete, { id }) =>
    thresholdProposalCases.answerThresholdProposal(
      thresholdProposalPortsFor(athlete),
      id,
      'approved'
    ),
  declineThresholdProposal: (athlete, { id }) =>
    thresholdProposalCases.answerThresholdProposal(
      thresholdProposalPortsFor(athlete),
      id,
      'declined'
    ),
  // Always accepted: the report is kept even when there is nothing to ease.
  reportPain: async (athlete, payload, command) => {
    await reportPain(athlete, payload, command)
    return ACCEPTED
  },
} satisfies CommandHandlers<AthleteScope>

export const {
  addGoalEvent,
  changeGoalEvent,
  removeGoalEvent,
  draftSeasonPlan,
  approveSeasonPlan,
  declineSeasonPlan,
  approveProposal,
  declineProposal,
  chooseWorkoutOption,
  applyWorkoutOption,
  undoWorkoutChange,
  proposeScenario,
} = planningCommands

/** Deletes every Goal Event and its Forecasts, Kept Week, Pain Report, Season Plan, change to a strength Workout, decline, Proposal and answer to a Threshold Proposal of an Athlete whose account is erased, each row before the rows it names. */
export const planningEraser = eraserOf(
  exerciseChanges,
  exerciseMarks,
  forecasts,
  keptWeeks,
  goalEvents,
  painReports,
  thresholdProposalAnswers,
  proposalAnswers,
  proposals,
  seasonPlanApprovals,
  seasonPlanDeclines,
  seasonPlanVersions
)

export const planningCopier: Copier = [
  copied(goalEvents),
  copied(seasonPlanVersions),
  copied(seasonPlanApprovals),
  copied(seasonPlanDeclines),
  copied(proposals),
  copied(proposalAnswers),
  copied(thresholdProposalAnswers),
  copied(painReports),
  copied(forecasts),
  copied(keptWeeks),
  copied(exerciseChanges),
  copied(exerciseMarks),
]
