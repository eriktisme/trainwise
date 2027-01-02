import { v5 as uuidv5 } from 'uuid'

import { noticeInsightsToday } from '@/domain/contexts/coaching/app/insights'
import {
  forecastsForInsights,
  insightIdOf,
} from '@/domain/contexts/coaching/domain/insight'

import type { TimeOfDay, Weekday } from '@/domain/contexts/athletes'
import type { GoalEvent } from '@/domain/contexts/planning'
import {
  type KeyedWorkout,
  keyedWorkoutsOf,
  workoutIdOf,
} from '@/domain/contexts/planning/domain/workouts'
import {
  engineThresholdsOf,
  evidenceThroughOf,
  type ThresholdAnswer,
  thresholdProposalIdOf,
  thresholdsInputFrom,
} from '@/domain/contexts/planning/domain/threshold-proposal'
import { offerEasierDay } from '@/domain/contexts/planning/app/easier-day'
import { updateForecasts } from '@/domain/contexts/planning/app/forecasts'
import { closeWeeks } from '@/domain/contexts/planning/app/kept-weeks'
import {
  answerMissedWorkouts,
  answerOpenMissedWorkouts,
} from '@/domain/contexts/planning/app/missed-workouts'
import type {
  ApprovalPorts,
  MissedWorkoutPorts,
  ThresholdProposalPorts,
} from '@/domain/contexts/planning/app/ports'
import {
  approveProposal,
  declineProposal,
  type ProposalDrafted,
  waitingProposals,
} from '@/domain/contexts/planning/app/proposals'
import {
  approveSeasonPlan,
  draftSeasonPlan,
  redraftSeasonPlan,
} from '@/domain/contexts/planning/app/season-plans'
import {
  answerThresholdProposal,
  thresholdProposals,
} from '@/domain/contexts/planning/app/threshold-proposals'
import { easierDayIdOf } from '@/domain/contexts/planning/domain/proposal'
import {
  RECENT_DAYS,
  recentSessionsOf,
  whyNotApprovable,
} from '@/domain/contexts/planning/domain/season-plan'
import {
  type NewActivity,
  REPLACES_WITHIN_DAYS,
} from '@/domain/contexts/training'
import { matchActivities } from '@/domain/contexts/training/app/match-activities'
import type { WellnessDay } from '@/domain/contexts/wellness'
import { recordCheckIn } from '@/domain/contexts/wellness/app/check-ins'
import {
  type ReadinessPorts,
  readinessToday,
} from '@/domain/contexts/wellness/app/readiness'
import {
  isPlausible,
  MEASURE_RULES,
  type Measure,
} from '@/domain/contexts/wellness/domain/wellness'
import {
  BESTS_DAYS,
  conditionOn,
  DONE_DAYS,
  ENGINE_VERSION,
  type InsightInput,
  MISSED_DAYS,
  READINESS_DAYS,
  type PlanInput,
  type Readiness,
  type Reason,
  type SeasonPlan,
} from '@/domain/engine'
import { dayIn, todayFor } from '@/domain/platform/time-zone'

import { seededRandom } from '../random'
import type { SyntheticAthlete } from '../roster'
import {
  bodyIn,
  raced,
  recorded,
  simulateSeason,
  stepsOf,
  wellnessRandom,
} from '../season'
import { syntheticThresholds } from '../thresholds'
import { simulateWellness } from '../wellness'
import { addDays, momentAt, mondayOf, wallClockOf } from './clock'
import { type Observation, type ProposalFor, proposalFor } from './observations'
import { type Policy, POLICIES } from './policy'
import {
  inMemoryForecasts,
  inMemoryInsights,
  inMemoryKeptWeeks,
  inMemoryMatching,
  inMemoryPlanning,
  inMemoryWellness,
  type PlanningStore,
} from './stores'

/** The weeks of their usual pattern before the season, so the first plan starts from their history and Readiness has a usual range. */
export const HISTORY_WEEKS = 18

// A Monday, so the season's Weeks are the plan's.
export const DEFAULT_STARTS_ON = '2027-01-04'

// Fixed, so the same athlete, seed and day always name the same Draft and message.
const NAMESPACE = '5f0c2a8e-71d4-4b6a-9e3c-0d8b4f2a6c19'

const HOUR = 60

// When each part of the athlete's day happens, in minutes after their midnight.
const MATCHING_RUNS = 4 * HOUR
const NIGHT_ARRIVES = 7 * HOUR
const STARTS: Readonly<Record<TimeOfDay, number>> = {
  morning: 7 * HOUR + 30,
  midday: 12 * HOUR,
  evening: 18 * HOUR,
}

const WEEKDAYS: readonly Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

/** What a scripted event may change of the athlete's day. */
export interface DayControls {
  /** Keeps them from training today, as a missed day or illness would. */
  readonly rest: () => void
  /** Has them do each of today's sessions `share` times as long as planned, as a block done harder than planned would. */
  readonly longer: (share: number) => void
}

/** Something life does to the athlete on a day, applied at their midnight, before anything else that day. */
export interface SeasonEvent {
  /** One line for the report. */
  readonly label: string
  readonly apply: (day: DayControls) => void
}

export interface FastForward {
  readonly seed: string
  /** The weeks up to the first Goal Event, on the last day of them; the season goes on to the last Goal Event. */
  readonly weeks: number
  /** The Monday the season starts, in the athlete's time zone. */
  readonly startsOn?: string
  /** The season's last day, the last Goal Event's unless given. */
  readonly through?: string
  readonly policy?: Policy
  /** The Athlete's ID, which every Workout's ID comes from. */
  readonly athleteId?: string
  /** Where the planning context keeps Versions and Proposals; in memory unless given. */
  readonly planning?: (stamp: () => Date) => PlanningStore
  /** What happens to the athlete on a day besides training, such as an injected scenario. */
  readonly eventsOn?: (day: string) => readonly SeasonEvent[]
  /** Hears every Observation as it happens. */
  readonly observe?: (observation: Observation) => void
}

export interface Simulation {
  readonly athlete: SyntheticAthlete
  readonly seed: string
  readonly weeks: number
  readonly startsOn: string
  readonly engineVersion: string
  readonly policy: string
  readonly goalEvents: readonly GoalEvent[]
  readonly observations: readonly Observation[]
}

/** The roster's Goal Events, spaced as it spaces them, the first on the last day of `weeks`. */
export const goalEventsFor = (
  athlete: SyntheticAthlete,
  startsOn: string,
  weeks: number,
  idOf: (name: string) => string
): GoalEvent[] => {
  const first = Math.min(...athlete.goalEvents.map(({ inDays }) => inDays))
  return athlete.goalEvents.map(({ inDays, ...event }) => ({
    ...event,
    id: idOf(event.name),
    date: addDays(startsOn, weeks * 7 - 1 + inDays - first),
  }))
}

// Keying a plan reads all of it, and a day asks for today's Workouts several times.
const keyedOf = new WeakMap<SeasonPlan, KeyedWorkout[]>()
const keyed = (plan: SeasonPlan): KeyedWorkout[] => {
  const known = keyedOf.get(plan)
  if (known !== undefined) return known
  const made = keyedWorkoutsOf(plan)
  keyedOf.set(plan, made)
  return made
}

const loadOf = (workout: { readonly kind: string }) =>
  'trainingLoad' in workout && typeof workout.trainingLoad === 'number'
    ? workout.trainingLoad
    : 0

/**
 * Fast-forwards a Synthetic Athlete's season through the planning context's
 * own use cases, day by day on a simulated clock in their time zone. Each
 * day matching runs at 04:00 and answers what it marks missed, the night
 * arrives at 07:00 with Readiness, a Check-in and maybe an easier day, the
 * policy answers what waits, and the athlete does today's Workouts as
 * reliably as their roster entry says. The same athlete, seed and engine
 * give the same Observations.
 */
export const fastForward = async (
  athlete: SyntheticAthlete,
  options: FastForward
): Promise<Simulation> => {
  const { seed, weeks, startsOn = DEFAULT_STARTS_ON } = options
  const policy: Policy = options.policy ?? POLICIES['approve-all']
  if (mondayOf(startsOn) !== startsOn)
    throw new Error(`A season starts on a Monday, not ${startsOn}.`)
  const { timeZone } = athlete
  const athleteId =
    options.athleteId ?? uuidv5(`${seed}:${athlete.key}`, NAMESPACE)
  // From the Athlete and the season too, so two seasons stored for different Athletes, or one twice, never share an ID.
  const idOf = (name: string) =>
    uuidv5(`${athleteId}:${seed}:${athlete.key}:${startsOn}:${name}`, NAMESPACE)
  const observations: Observation[] = []
  const observe = (observation: Observation) => {
    observations.push(observation)
    options.observe?.(observation)
  }

  // The simulated clock, and a stamp always later than the last, as a database's clock is.
  let now = momentAt(startsOn, 0, timeZone)
  let stamped = 0
  const stamp = () => {
    stamped = Math.max(stamped + 1, now.getTime())
    return new Date(stamped)
  }
  const today = () => todayFor(now, timeZone)

  const totalWeeks = HISTORY_WEEKS + weeks
  let goalEvents = goalEventsFor(athlete, startsOn, weeks, idOf)
  // As Intervals.icu last set them, some weeks before the season, from the body they had then, so a Threshold Proposal can catch up with what they gained since.
  let thresholds = {
    ...syntheticThresholds(
      bodyIn(athlete, HISTORY_WEEKS - 6, totalWeeks),
      momentAt(startsOn, 0, timeZone)
    ),
    mirroredAt: momentAt(startsOn, 0, timeZone),
  }
  const history = simulateSeason(athlete, {
    seed,
    endsOn: momentAt(startsOn, 0, timeZone),
    weeks: HISTORY_WEEKS,
    ofWeeks: totalWeeks,
  }).activities
  const matching = inMemoryMatching()
  // Each Activity with the day it started where the athlete is and their wall clock then, worked out once.
  const activities: (NewActivity & {
    readonly day: string
    readonly wall: Date
  })[] = []
  const keep = (activity: NewActivity) => {
    const kept = {
      ...activity,
      day: dayIn(activity.startedAt, timeZone),
      wall: new Date(wallClockOf(activity.startedAt, timeZone)),
    }
    activities.push(kept)
    matching.record(toMatch(kept))
  }
  const random = seededRandom(`${seed}:${athlete.key}:fast-forward`)

  const planning = (
    options.planning ?? ((at) => inMemoryPlanning(athleteId, at))
  )(stamp)
  const { seasonPlans, proposals } = planning
  for (const activity of history) keep(activity)
  const wellness = inMemoryWellness()
  const forecasts = inMemoryForecasts()
  const insights = inMemoryInsights()
  const keptWeeks = inMemoryKeptWeeks()
  // Every Week judged so far, which a Forecast judges its Goal Event's Limiter by.
  const judgedWeeks: { readonly weekOf: string; readonly kept: boolean }[] = []

  // History by each Activity's own day where the athlete is, as planInputOf reads it.
  const inputFor = async (first: string): Promise<PlanInput> => {
    const from = addDays(first, -RECENT_DAYS)
    const recent = activities.filter(({ day }) => from <= day && day < first)
    const sessions = recent.map((activity) => ({
      on: activity.day,
      sport: activity.sport,
      durationSeconds: activity.durationSeconds,
      raced: activity.race === true,
    }))
    return {
      startsOn: first,
      goalEvents,
      availability: athlete.availability,
      interruptions: [],
      thresholds: engineThresholdsOf(thresholds, timeZone).map(
        ({ setOn: _setOn, ...each }) => each
      ),
      recentActivities: recent.map((activity) => ({
        on: activity.day,
        sport: activity.sport,
        trainingLoad: activity.trainingLoad,
      })),
      recentRuns: recentSessionsOf('running', sessions),
      recentRides: recentSessionsOf('cycling', sessions),
      strengthHistory: [],
    }
  }
  const ports: MissedWorkoutPorts & ApprovalPorts = {
    seasonPlans,
    inputFor,
    now: () => now,
    proposals,
    today: async () => today(),
    todayDone: async () => matching.doneOn(today()),
    // A season never offers more Availability, so its hours never change.
    setHoursPerWeek: async () => {},
    // Nor does it train in time off, so no Interruption changes.
    takeDayOutOfInterruption: async () => {},
    preparesProposals: async () => true,
    missedWorkouts: async (from, until) => matching.missedBetween(from, until),
    noteMissed: async (workoutId, reasons) =>
      matching.noteMissed(workoutId, reasons),
    workoutIdOf: (key) => workoutIdOf(athleteId, key),
    daysPlanned: planning.daysPlanned,
    daysDoneAfter: async (last) => {
      const [from, until] = [
        addDays(last, 1),
        addDays(last, REPLACES_WITHIN_DAYS),
      ]
      const done = matching.doneBetween(from, until)
      return (await planning.daysPlanned(from, until)).filter((day) =>
        day.workouts.some(({ key }) => done.has(workoutIdOf(athleteId, key)))
      )
    },
  }

  // Wellness, as the night of each day arrives, worked out from every session before it.
  let mornings = new Map<string, WellnessDay>()
  const { illFrom: _ill, ...healthy } = athlete
  const firstMorning = Date.parse(
    `${addDays(startsOn, -7 * HISTORY_WEEKS)}T00:00:00Z`
  )
  const nightArrives = () => {
    const days = simulateWellness(
      healthy,
      activities.map((activity) => ({ ...activity, startedAt: activity.wall })),
      {
        firstDay: firstMorning,
        endsOn: new Date(wallClockOf(now, timeZone)),
        weeks: totalWeeks,
        random: wellnessRandom(seed, athlete),
      }
    )
    mornings = new Map(
      days.map(({ day, measures }) => [
        day,
        {
          day,
          values: Object.entries(measures).map(([measure, value]) => ({
            measure: measure as Measure,
            value,
            unit: MEASURE_RULES[measure as Measure].unit,
            plausible: isPlausible(measure as Measure, value),
            provider: 'synthetic',
          })),
        },
      ])
    )
  }
  const readinessPorts: ReadinessPorts = {
    store: wellness.store,
    checkIns: wellness.checkIns,
    wellnessOf: async (from, to) =>
      [...mornings.values()].filter(({ day }) => from <= day && day <= to),
    loadsBetween: async (from, until) =>
      activities.filter(
        ({ startedAt }) => from <= startedAt && startedAt < until
      ),
    checkInDay: async (day) => ({
      workouts: (await todaysWorkouts(day)).map(({ workout }) => ({
        kind: workout.kind,
      })),
      interruptions: [],
      painReports: [],
    }),
  }

  const todaysWorkouts = async (day: string) => {
    const current = await seasonPlans.current()
    return current === null
      ? []
      : keyed(current.plan).filter(({ workout }) => workout.date === day)
  }

  const observeDrafted = async (
    answering: ProposalFor,
    id: string | null,
    {
      proposal: drafted,
      withdrawn,
    }: {
      readonly withdrawn: number
      readonly proposal: ProposalDrafted | { readonly status: string }
    }
  ) => {
    const found =
      id !== null && drafted.status === 'drafted'
        ? await proposals.find(id)
        : null
    observe({
      kind: 'proposal',
      day: today(),
      for: answering,
      status: drafted.status,
      why:
        'violations' in drafted
          ? drafted.violations.map(({ code }) => code)
          : 'reason' in drafted
            ? [drafted.reason]
            : [],
      proposal: found,
      withdrawn,
    })
  }

  const answerMissed = async (answer: { id: string; day: string }) => {
    const before = new Set(
      matching
        .missedBetween(addDays(answer.day, -7), addDays(answer.day, 7))
        .filter(({ reasons }) => reasons.length > 0)
        .map(({ workoutId }) => workoutId)
    )
    const answered = await answerMissedWorkouts(ports, answer)
    await observeDrafted('missed workouts', answer.id, answered)
    if (answered.proposal.status === 'skipped')
      for (const workout of matching.missedBetween(
        addDays(answer.day, -7),
        addDays(answer.day, 7)
      ))
        if (workout.reasons.length > 0 && !before.has(workout.workoutId))
          observe({
            kind: 'skipped',
            day: today(),
            workoutId: workout.workoutId,
            date: workout.date,
            sport: workout.sport,
            reasons: workout.reasons as readonly Reason[],
          })
  }

  // What the jobs Worker does once matching runs: close the Weeks ended, answer what it marked missed, then the Forecasts.
  const runMatching = async () => {
    await matchActivities({
      matches: matching.matches,
      questions: matching.questions,
      workoutsPlanned: planning.workoutsPlanned,
      now: () => now,
      timeZone,
      asks: async () => false,
      reviews: { ask: async () => {}, askAgain: async () => {} },
    })
    for (const week of await closeWeeks({
      keptWeeks,
      now: () => now,
      timeZone: async () => timeZone,
      daysPlanned: planning.workoutsPlanned,
      loadDone: async (from, until) => {
        const done = new Map<string, number>()
        for (const { day, trainingLoad } of activities)
          if (from <= day && day <= until)
            done.set(day, (done.get(day) ?? 0) + trainingLoad)
        return done
      },
      forecastsNow: async () => [],
      announce: async () => {},
      interruptions: async () => [],
    })) {
      judgedWeeks.push({ weekOf: week.weekOf, kept: week.kept })
      observe({ kind: 'kept week', day: today(), week })
    }
    // Matching marks them all in one transaction; the jobs Worker then answers each message.
    const announced = matching.takeAnnounced()
    for (const { missed, workout } of announced)
      observe({
        kind: 'missed',
        day: today(),
        workoutId: workout.workoutId,
        date: workout.date,
        sport: workout.sport,
        missed,
      })
    for (const { missed, workout } of announced)
      await answerMissed({
        id: uuidv5(
          `${athleteId}:${missed ? 'missed' : 'no longer missed'}:${workout.workoutId}:${now.toISOString()}`,
          NAMESPACE
        ),
        day: workout.date,
      })
    await updateForecasts({
      forecasts: forecasts.forecasts,
      goalEvents: async () => goalEvents,
      today: async () => today(),
      sourcesFor: async (from, until) => {
        const current = await seasonPlans.current()
        const followedFrom = addDays(from, -28)
        const yesterday = addDays(until, -1)
        return {
          thresholds: engineThresholdsOf(thresholds, timeZone),
          weightKilograms: thresholds.weightKilograms,
          activities: activities.map((activity) => ({
            on: activity.day,
            sport: activity.sport,
            durationSeconds: activity.durationSeconds,
            distanceMeters: activity.distanceMeters,
            trainingLoad: activity.trainingLoad,
            best20MinutePower: activity.best20MinutePower ?? null,
            paceByHeartRate: activity.paceByHeartRate ?? null,
            heartRateDrift: activity.heartRateDrift ?? null,
            elevationGainMeters: activity.elevationGainMeters ?? null,
            race: activity.race === true,
          })),
          plan:
            current === null
              ? null
              : { versionId: current.id, plan: current.plan },
          planned: (
            await planning.workoutsPlanned(followedFrom, yesterday)
          ).map(({ date, workouts }) => ({
            date,
            workoutIds: workouts
              .filter(({ seconds }) => seconds !== null)
              .map(({ id }) => id),
          })),
          done: matching.doneBetween(followedFrom, yesterday),
          judgedWeeks,
        }
      },
    })
    for (const stored of forecasts.onDay(today()))
      observe({
        kind: 'forecast',
        day: today(),
        goalEventId: stored.goalEventId,
        forecast: stored.forecast,
      })
  }

  // What the jobs Worker does after any approval: match again, then answer every open Missed Workout against the new Version.
  const afterApproval = async (versionId: string) => {
    await runMatching()
    for (const answered of await answerOpenMissedWorkouts(ports, {
      id: versionId,
    }))
      await observeDrafted('missed workouts', null, answered)
  }

  const answerDraft = async () => {
    const current = await seasonPlans.current()
    const newest = await seasonPlans.newest()
    if (
      newest === null ||
      newest.id === current?.id ||
      whyNotApprovable(newest, current?.id ?? null, newest.id) !== null ||
      answeredDrafts.has(newest.id)
    )
      return false
    const first = current === null
    // One made in the place of a Draft just refused is answered the same day.
    if (
      !first &&
      refusedOn !== today() &&
      today() < addDays(newest.input.startsOn, policy.draftWaitsDays ?? 0)
    )
      return false
    answeredDrafts.add(newest.id)
    if (
      !first &&
      policy.answer({ kind: 'draft', version: newest }) !== 'approve'
    ) {
      observe({
        kind: 'season plan',
        day: today(),
        version: newest,
        answer: 'declined',
        current: null,
      })
      return true
    }
    const outcome = await approveSeasonPlan(ports, newest.id)
    const accepted = outcome.status === 'accepted'
    observe({
      kind: 'season plan',
      day: today(),
      version: newest,
      answer: accepted ? 'approved' : 'refused',
      current: accepted ? await seasonPlans.current() : null,
    })
    if (accepted) await afterApproval(newest.id)
    else refusedOn = today()
    return true
  }
  let refusedOn: string | null = null
  const answeredDrafts = new Set<string>()

  // The athlete opens the app: the policy answers each Proposal waiting, oldest first, then a waiting Draft.
  const answerWaiting = async () => {
    const seen = new Set<string>()
    for (let round = 0; ; round++) {
      if (round > 50) throw new Error(`Answering never settled on ${today()}.`)
      const next = (await waitingProposals(ports)).find(
        ({ proposal }) => !seen.has(proposal.id)
      )
      if (next === undefined) {
        if (await answerDraft()) continue
        return
      }
      const { proposal } = next
      seen.add(proposal.id)
      const answer = policy.answer({
        kind: 'proposal',
        for: proposalFor(proposal),
        proposal,
      })
      const outcome =
        answer === 'approve'
          ? await approveProposal(ports, proposal.id)
          : await declineProposal(ports, proposal.id)
      observe({
        kind: 'answer',
        day: today(),
        proposal,
        answer: answer === 'approve' ? 'approved' : 'declined',
        outcome: outcome.status === 'accepted' ? 'accepted' : outcome.reason,
      })
      if (answer === 'approve' && outcome.status === 'accepted') {
        const current = await seasonPlans.current()
        if (current !== null) await afterApproval(current.id)
      }
    }
  }

  const thresholdAnswers: ThresholdAnswer[] = []
  const approvedThresholds: InsightInput['approved'][number][] = []
  const thresholdPorts: ThresholdProposalPorts = {
    answers: {
      all: async () => thresholdAnswers,
      add: async (proposal, answer) => {
        thresholdAnswers.push({
          proposalId: proposal.id,
          sport: proposal.sport,
          measure: proposal.measure,
          evidenceThrough: evidenceThroughOf(proposal),
          answer,
        })
      },
    },
    // As the Postgres adapter reads them, on the athlete's own day.
    inputFor: async (day) =>
      thresholdsInputFrom(day, thresholds, activities, timeZone),
    currentPlan: async () => (await seasonPlans.current())?.plan ?? null,
    today: async () => today(),
    idOf: (likely) => thresholdProposalIdOf(athleteId, likely),
    proposalsOffSince: async () => null,
  }

  // An approved Threshold is one the athlete sets at Intervals.icu, which the next copy mirrors back.
  const answerThresholds = async () => {
    for (const proposal of await thresholdProposals(thresholdPorts)) {
      const answer = policy.answer({ kind: 'threshold', proposal })
      const outcome = await answerThresholdProposal(
        thresholdPorts,
        proposal.id,
        answer === 'approve' ? 'approved' : 'declined'
      )
      observe({
        kind: 'threshold',
        day: today(),
        proposal,
        answer: answer === 'approve' ? 'approved' : 'declined',
        outcome: outcome.status === 'accepted' ? 'accepted' : outcome.reason,
      })
      if (answer !== 'approve' || outcome.status !== 'accepted') continue
      if (proposal.current !== null)
        approvedThresholds.push({
          proposalId: proposal.id,
          sport: proposal.sport,
          measure: proposal.measure,
          from: proposal.current,
          to: proposal.likely,
          on: today(),
        })
      thresholds = {
        ...thresholds,
        mirroredAt: now,
        sports: thresholds.sports.map((each) =>
          each.sport !== proposal.sport
            ? each
            : {
                ...each,
                ...(proposal.measure === 'power'
                  ? { thresholdPower: proposal.likely }
                  : proposal.measure === 'pace'
                    ? { thresholdPace: proposal.likely }
                    : { thresholdHeartRate: proposal.likely }),
                setAt: now,
              }
        ),
      }
    }
  }

  // The current plan's Phases, and its Workouts of the last DONE_DAYS an Activity carried out, and whether in full, as the coaching context reads them.
  const planDone = async (day: string) => {
    const plan = (await seasonPlans.current())?.plan ?? null
    if (plan === null) return { phases: [], done: [] }
    const from = addDays(day, 1 - DONE_DAYS)
    const done = matching.doneBetween(from, day)
    const completed = matching.completedBetween(from, day)
    return {
      phases: plan.phases,
      done: keyedWorkoutsOf(plan).flatMap(({ key, workout }) => {
        const id = workoutIdOf(athleteId, key)
        return workout.date >= from && done.has(id) && 'sport' in workout
          ? [
              {
                day: workout.date,
                sport: workout.sport,
                completed: completed.has(id),
              },
            ]
          : []
      }),
    }
  }

  // The Update as the athlete opens the app, before they answer anything, as the API keeps them.
  const noticeInsights = async () => {
    const changes = await noticeInsightsToday({
      insights,
      today: async () => today(),
      inputFor: async (day) => ({
        today: day,
        loads: activities.map(({ day: on, trainingLoad }) => ({
          day: on,
          trainingLoad,
        })),
        readiness: wellness.judgedBetween(
          addDays(day, 1 - READINESS_DAYS),
          day
        ),
        missed: matching
          .missedBetween(addDays(day, -MISSED_DAYS), addDays(day, -1))
          .map(({ date }) => date),
        forecasts: forecastsForInsights(forecasts.latest()),
        thresholds: await thresholdProposals(thresholdPorts),
        // A simulated season recaps no race yet, so its Insight checks restate no rule for one.
        races: [],
        goalEventAhead: true,
        approved: approvedThresholds,
        ...(await planDone(day)),
        // A season never offers more Availability, which the jobs Worker's matching drafts.
        moreAvailability: [],
        // Nor a Threshold Test, which the API's Update offers.
        thresholdTests: [],
        bests: activities
          .filter(({ day: on }) => on >= addDays(day, -BESTS_DAYS) && on <= day)
          .map(
            ({ id, sport, startedAt, day: on, bestEfforts, powerCurve }) => ({
              activityId: id,
              sport,
              startedAt: startedAt.toISOString(),
              day: on,
              bestEfforts: bestEfforts ?? null,
              powerCurve: powerCurve ?? null,
              bestsHidden: false,
              hiddenEfforts: [],
            })
          ),
      }),
      waiting: async () => ({
        proposals: (await waitingProposals(ports)).map(
          ({ proposal }) => proposal
        ),
        thresholdProposals: await thresholdProposals(thresholdPorts),
      }),
      idOf: (kind, subject, raisedOn) =>
        insightIdOf(athleteId, kind, subject, raisedOn),
    })
    const all = insights.all()
    for (const each of changes) {
      const insight =
        each.change === 'raise'
          ? each.insight
          : all.find(({ id }) => id === each.id)
      if (insight === undefined || each.change === 'suggest') continue
      observe({
        kind: 'insight',
        day: today(),
        change:
          each.change === 'raise'
            ? 'raised'
            : each.change === 'reopen'
              ? 'reopened'
              : 'passed',
        insight,
      })
    }
  }

  const morning = async () => {
    nightArrives()
    const first = await readinessToday(readinessPorts, {
      now,
      timeZone,
      deciding: 'night-arrived',
    })
    const asked = first.checkIn?.questions ?? []
    let readiness: Readiness = first.stored.readiness
    let checkIn = null
    if (asked.length > 0) {
      // A healthy athlete feels as usual; an injected scenario says otherwise.
      const answers = asked.map((question) => ({
        question,
        answer: 'usual' as const,
      }))
      await recordCheckIn(
        {
          checkIns: wellness.checkIns,
          reportPain: async () => {},
          timeZone,
        },
        { day: today(), answers },
        now
      )
      readiness = (
        await readinessToday(readinessPorts, {
          now,
          timeZone,
          deciding: 'app-opened',
        })
      ).stored.readiness
      checkIn = { questions: asked, answers }
    }
    observe({
      kind: 'readiness',
      day: today(),
      first: first.stored.readiness,
      readiness,
      checkIn,
    })
    let id: string | null = null
    const offered = await offerEasierDay(ports, {
      readiness,
      idOf: (versionId, judgement, drafted) => {
        id = easierDayIdOf(
          athleteId,
          readiness.day,
          versionId,
          judgement,
          drafted
        )
        return id
      },
    })
    await observeDrafted('easier day', id, offered)
    await noticeInsights()
    await answerWaiting()
    await answerThresholds()
  }

  // Each of today's Workouts, done as reliably as the roster says, at the time of day their Availability gives it.
  const train = async (
    day: string,
    trains: boolean,
    week: number,
    share: number
  ) => {
    const preferred = athlete.availability.preferredDays.find(
      (each) => each.day === WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]
    )
    // Past the first Goal Event they keep gaining at the same rate.
    const body = bodyIn(athlete, HISTORY_WEEKS + week, totalWeeks)
    let planned = 0
    let done = 0
    let count = 0
    const workouts = await todaysWorkouts(day)
    const times = preferred?.times ?? []
    // Each session takes the next time of day the Availability gives; past the last, each starts 90 minutes after the one before.
    let session = 0
    for (const { key, workout } of workouts) {
      if (workout.kind === 'goal-event') {
        const event = goalEvents.find(({ id }) => id === workout.goalEventId)
        // Raced on the day, as a watch records it; matching pairs it with its Goal Event.
        const race =
          trains && event !== undefined
            ? raced(
                event,
                body,
                momentAt(
                  day,
                  STARTS.morning + Math.floor(random() * 30),
                  timeZone
                ),
                random
              )
            : null
        if (race !== null) {
          keep(race)
          done += race.trainingLoad
        }
        observe({
          kind: 'workout',
          day,
          key,
          workoutId: workoutIdOf(athleteId, key),
          workout,
          done:
            race === null
              ? null
              : {
                  minutes: Math.round(race.durationSeconds / 60),
                  trainingLoad: race.trainingLoad,
                },
        })
        continue
      }
      planned += workout.trainingLoad
      const slot = session
      session += 1
      const goes = random() < athlete.reliability
      if (!trains || !goes) {
        observe({
          kind: 'workout',
          day,
          key,
          workoutId: workoutIdOf(athleteId, key),
          workout,
          done: null,
        })
        continue
      }
      const time = times[slot] ?? times.at(-1) ?? 'evening'
      const later = Math.max(0, slot - Math.max(0, times.length - 1))
      const startedAt = momentAt(
        day,
        STARTS[time] + 90 * later + Math.floor(random() * 30),
        timeZone
      )
      const hours = workout.minutes / 60
      const activity = recorded(
        {
          day: 0,
          startHour: 0,
          sport: workout.sport,
          name: workout.template,
          minutes: Math.round(workout.minutes * share),
          intensity: Math.sqrt(workout.trainingLoad / (hours * 100)),
          steps:
            share === 1
              ? stepsOf(workout)
              : stepsOf(workout)?.map((step) => ({
                  ...step,
                  minutes: step.minutes * share,
                })),
        },
        body,
        startedAt,
        random
      )
      keep(activity)
      done += activity.trainingLoad
      count += 1
      observe({
        kind: 'workout',
        day,
        key,
        workoutId: workoutIdOf(athleteId, key),
        workout,
        done: {
          minutes: Math.round(activity.durationSeconds / 60),
          trainingLoad: activity.trainingLoad,
        },
      })
    }
    return {
      planned,
      done,
      workouts: workouts.filter(({ workout }) => workout.kind !== 'goal-event')
        .length,
      workoutsDone: count,
    }
  }

  const plannedInWeek = async (monday: string) => {
    const current = await seasonPlans.current()
    return current === null
      ? 0
      : keyed(current.plan)
          .filter(
            ({ workout }) =>
              monday <= workout.date && workout.date <= addDays(monday, 6)
          )
          .reduce((sum, { workout }) => sum + loadOf(workout), 0)
  }

  let week = {
    startsOn: startsOn,
    plannedAtStart: 0,
    planned: 0,
    done: 0,
    workouts: 0,
    workoutsDone: 0,
  }
  // On to the last Goal Event, so the season holds every race and the training after the first.
  const lastDay =
    options.through ??
    goalEvents
      .map(({ date }) => date)
      .reduce(
        (last, date) => (date > last ? date : last),
        addDays(startsOn, weeks * 7 - 1)
      )
  for (let index = 0; addDays(startsOn, index) <= lastDay; index++) {
    const day = addDays(startsOn, index)
    now = momentAt(day, 0, timeZone)
    let trains = true
    let share = 1
    for (const event of options.eventsOn?.(day) ?? []) {
      observe({ kind: 'event', day, label: event.label })
      event.apply({
        rest: () => {
          trains = false
        },
        longer: (longer) => {
          share = longer
        },
      })
    }
    if (index === 0) {
      // Setting up: the phone asks for a first Draft, and the athlete approves it.
      await draftSeasonPlan(ports, { id: idOf('first draft'), startsOn: day })
      await answerDraft()
    }
    const entered = policy.entersRace
    if (
      entered !== undefined &&
      day === addDays(startsOn, 7 * (entered.inWeek - 1))
    ) {
      const date = addDays(startsOn, 7 * entered.forWeek - 1)
      goalEvents = [
        ...goalEvents,
        {
          id: idOf('race entered'),
          name: 'Race entered on the way',
          date,
          sport: 'running',
          distanceMeters: 10_000,
          climbingMeters: null,
          courseType: null,
          priority: 'A',
          minimumTarget: { kind: 'finish' },
          stretchTarget: null,
        },
      ]
      observe({ kind: 'event', day, label: `enters a 10 km race on ${date}` })
      await redraftSeasonPlan(ports, { id: idOf('race entered draft') })
    }
    if (mondayOf(day) === day)
      week = {
        startsOn: day,
        plannedAtStart: await plannedInWeek(day),
        planned: 0,
        done: 0,
        workouts: 0,
        workoutsDone: 0,
      }
    now = momentAt(day, MATCHING_RUNS, timeZone)
    await runMatching()
    now = momentAt(day, NIGHT_ARRIVES, timeZone)
    await morning()
    const trained = await train(day, trains, Math.floor(index / 7), share)
    week = {
      ...week,
      planned: week.planned + trained.planned,
      done: week.done + trained.done,
      workouts: week.workouts + trained.workouts,
      workoutsDone: week.workoutsDone + trained.workoutsDone,
    }
    if (index % 7 === 6 || day === lastDay)
      observe({
        kind: 'week',
        ...week,
        endsOn: day,
        condition: conditionOn(
          activities.map(({ day: on, trainingLoad }) => ({
            day: on,
            trainingLoad,
          })),
          day
        ),
      })
  }
  return {
    athlete,
    seed,
    weeks,
    startsOn,
    engineVersion: ENGINE_VERSION,
    policy: policy.name,
    goalEvents,
    observations,
  }
}

// An Activity as matching reads it, on the day it started where the athlete is.
const toMatch = (activity: NewActivity & { readonly day: string }) => ({
  id: activity.id,
  sport: activity.sport,
  day: activity.day,
  seconds: activity.durationSeconds,
  distanceMeters: activity.distanceMeters,
  averageHeartRate: activity.averageHeartRate,
  averagePower: activity.averagePower,
  trainingLoad: activity.trainingLoad,
  intervals: null,
  effort: null,
})
