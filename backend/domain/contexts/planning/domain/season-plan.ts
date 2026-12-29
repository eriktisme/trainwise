import { v5 as uuidv5 } from 'uuid'

import {
  addDays,
  noHeavier,
  type PlanInput,
  type RecentRun,
  type SeasonPlan,
  weekReasonsAfterChange,
  type Workout,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'
import {
  dayIn,
  FURTHEST_EAST,
  FURTHEST_WEST,
} from '@/domain/platform/time-zone'

import { furthestDate } from './goal-event'
import { type KeyedWorkout, keyedWorkoutsOf } from './workouts'

/**
 * One Version of the Athlete's Season Plan, as the Training Engine made it.
 * It never changes: approving it adds an approval, and a later change of
 * plan is a new Version.
 */
export interface SeasonPlanVersion {
  readonly id: string
  /** The Version that was current when this one was drafted, or null when none was. */
  readonly basedOnId: string | null
  readonly engineVersion: string
  /**
   * Everything the engine read, so planSeason(input) under engineVersion
   * gives `plan` again; a Version approving a Proposal made keeps those of
   * the Version it changed, since only the Proposal's changes tell them apart,
   * and one approving a Draft made keeps the Draft's, since only the days up
   * to `keptUntil`, and later days holding a done Workout, tell them apart.
   */
  readonly input: PlanInput
  /** The Season Plan, with every reason and trade-off. */
  readonly plan: SeasonPlan
  /**
   * For a Version approving a Draft made: the Athlete's today up to which it
   * kept the days approved Versions planned, so `plan` is `input`'s plan
   * from the day after; a Version a Proposal made keeps its base's, since it
   * holds those days too; absent for any other Version.
   */
  readonly keptUntil?: string
  readonly draftedAt: Date
}

/** The `keptUntil` a Version a Proposal makes on top of this one carries on. */
export const keptFrom = ({
  keptUntil,
}: SeasonPlanVersion): { readonly keptUntil?: string } =>
  keptUntil === undefined ? {} : { keptUntil }

// Each reason is stable, for code; each message is the one sentence the app shows the Athlete.
const REFUSALS = {
  'no availability':
    'Tell TrainWise when you can train before it drafts your plan.',
  'season plan not found': 'That plan could not be found.',
  'season plan moved on':
    'Your plan has changed since this draft was made, so it was not accepted. Look at the newest draft instead.',
  'newer draft':
    'There is a newer draft of your plan, made from your latest changes. Accept that one instead.',
  'draft waited too long':
    'This draft was made on an earlier day and no longer fits your training, so it was not accepted. Look at the new draft TrainWise made today instead.',
  'season plan declined':
    'You declined this draft, so it was not accepted. Change anything, or draft your plan again, for a new one.',
  'season plan approved':
    'This plan is already the one you follow, so it was not declined.',
  'no season plan to keep':
    'You have no plan to keep yet, so this draft was not declined.',
  'proposal not found': 'That change to your plan could not be found.',
  'proposal moved on':
    'Your plan has changed since this change was proposed, so it was not made.',
  'proposal declined': 'You declined this change, so it was not made.',
  'proposal approved': 'This change is already in your plan.',
  'proposal too late':
    'This change was for today or a day already past, so it was not made.',
  'workout not found': 'That Workout is no longer in your plan.',
  'option not offered':
    'That change no longer fits your plan, so it was not proposed.',
  'change not made':
    'That change no longer fits your plan, so it was put back.',
  'change not undone':
    'Your plan has changed since, so that change could not be undone.',
  'scenario not proposed':
    'This what-if no longer fits your plan as it is now, so it was not proposed. Explore it again to see why.',
  'scenario too large':
    'This what-if changes too much of your plan for one change. Change your settings instead, and TrainWise drafts a new plan from them.',
  'threshold proposal not found':
    'Newer training has replaced this Threshold, or no longer shows it, so nothing was answered. Look at the newest one instead.',
  'threshold proposal approved': 'You already accepted this Threshold.',
  'threshold proposal declined': 'You already declined this Threshold.',
} as const

export type SeasonPlanRefusal = keyof typeof REFUSALS

// The same shape as the sync context's CommandOutcome, so a use case answers a Command as it is.
export type SeasonPlanAnswer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: SeasonPlanRefusal
      readonly message: string
      readonly keepsWrites?: true
    }

export const ACCEPTED: SeasonPlanAnswer = { status: 'accepted' }

/** The refusal, with its own sentence or, for one that names the rule it breaks, `message`. */
export const refused = (
  reason: SeasonPlanRefusal,
  message: string = REFUSALS[reason]
): Extract<SeasonPlanAnswer, { readonly status: 'refused' }> => ({
  status: 'refused',
  reason,
  message,
})

/**
 * Why a Draft cannot become the current Season Plan, or null when it can.
 * A Draft is stale once another Version was approved after it was drafted,
 * or once a newer Draft holds later changes.
 */
export const whyNotApprovable = (
  draft: SeasonPlanVersion,
  currentId: string | null,
  newestId: string
): SeasonPlanRefusal | null => {
  if (draft.basedOnId !== currentId) return 'season plan moved on'
  if (newestId !== draft.id) return 'newer draft'
  return null
}

/**
 * Whether the inputs moved on since a Version was drafted, given them as
 * they are now on its own first day, so the days passing alone never count.
 * Its Activities stand unless `history` is asked for, so an Activity synced
 * since never pushes aside a Draft the Athlete has not answered; once no
 * Draft waits, the history before its first day counts too (#263). A new
 * engine version never counts, since only a change to the inputs drafts.
 * Anything Activities feed is history, `strengthHistory` included once a
 * Provider fills it (#84). The count of loading Weeks before it never
 * counts: only a new approval moves it, and a Version stored before engine
 * 1.28.0 lacks it.
 */
export const inputsMoved = (
  version: SeasonPlanVersion,
  input: PlanInput,
  { history = false }: { readonly history?: boolean } = {}
): boolean =>
  canonical(withoutCourses(version.input)) !==
    canonical(
      withoutCourses({
        ...input,
        recentActivities: version.input.recentActivities,
        ...(history ? {} : { strengthHistory: version.input.strengthHistory }),
        loadingWeeksBefore: version.input.loadingWeeksBefore,
        // A Version stored before engine 1.36.0 knows no runs, and that alone never drafts.
        recentRuns:
          history && version.input.recentRuns !== undefined
            ? input.recentRuns
            : version.input.recentRuns,
        recentRides:
          history && version.input.recentRides !== undefined
            ? input.recentRides
            : version.input.recentRides,
        beforeTimeOff:
          history && version.input.beforeTimeOff !== undefined
            ? input.beforeTimeOff
            : version.input.beforeTimeOff,
      })
    ) ||
  (history &&
    !sameActivities(
      version.input.startsOn,
      version.input.recentActivities,
      input.recentActivities
    ))

// A Version stored before #420 dated history in UTC, a day off each own day one way, its opening day either side, so that alone never drafts.
const sameActivities = (
  startsOn: string,
  stored: PlanInput['recentActivities'],
  now: PlanInput['recentActivities']
): boolean => {
  if (canonical(stored) === canonical(now)) return true
  const opening = daysBefore(startsOn, RECENT_DAYS)
  const days = (list: PlanInput['recentActivities'], shift: number) =>
    list
      .map(({ on, sport, trainingLoad }) => ({
        on: daysBefore(on, -shift),
        sport,
        trainingLoad,
      }))
      .filter(({ on }) => on > opening)
      .map(({ on, sport, trainingLoad }) => `${on} ${sport} ${trainingLoad}`)
      .toSorted()
      .join('\n')
  const own = days(now, 0)
  // Every Version gets this, safely: one stored since matches exactly, and a real change seldom moves every Activity one day.
  return [1, -1].some((shift) => days(stored, shift) === own)
}

// A course shapes only its Forecast, never the plan, and a Version stored before it has none.
const withoutCourses = (input: PlanInput): PlanInput => ({
  ...input,
  goalEvents: input.goalEvents.map(
    ({ climbingMeters: _climbing, courseType: _type, ...event }) => event
  ),
})

/**
 * The first day a Draft plans, from the phone's today: never before it is
 * today anywhere, since a Draft made offline days ago must not plan the
 * past, and never after.
 */
export const firstDayOf = (phoneToday: string, now: Date): string => {
  const earliest = dayIn(now, FURTHEST_WEST)
  const latest = dayIn(now, FURTHEST_EAST)
  // ISO calendar dates order as text.
  if (phoneToday < earliest) return earliest
  if (phoneToday > latest) return latest
  return phoneToday
}

/*
 * The first day of a Draft made after a change, which no phone names. The
 * newest Version's first day was the Athlete's own today, so it is kept
 * while it is still today somewhere; an older one gives way to their today
 * now, in their time zone, so a redraft never plans a day already past for
 * them nor leaves out the one they are in.
 */
export const redraftFirstDay = (
  newest: SeasonPlanVersion | null,
  now: Date,
  today: string
): string =>
  newest !== null &&
  firstDayOf(newest.input.startsOn, now) === newest.input.startsOn
    ? newest.input.startsOn
    : today

/**
 * The days of Activities and Pain Reports a Draft reads before its first
 * day: the engine's four Weeks before the first day's Week. Pain from before
 * it can still restrict the first days or keep them easy, and reports made
 * again over a week are how the engine sees that pain lasts.
 */
export const RECENT_DAYS = 35

/** The runs or rides the plan's own grow from, in whole minutes. A race is left out, since no one trains at its length the week after. */
export const recentSessionsOf = (
  of: 'running' | 'cycling',
  activities: readonly {
    readonly on: string
    readonly sport: string
    readonly durationSeconds: number
    readonly raced: boolean
  }[]
): RecentRun[] =>
  activities
    .filter(({ sport, raced }) => sport === of && !raced)
    .map(({ on, durationSeconds }) => ({
      on,
      minutes: Math.round(durationSeconds / 60),
    }))

export const daysBefore = (day: string, days: number): string =>
  addDays(day, -days)

export { todayFor } from '@/domain/platform/time-zone'

/**
 * The input without a Goal Event the API would refuse now as too far ahead,
 * such as one an older API stored, so no Draft reaches past two years.
 */
export const withinReach = (input: PlanInput, now: Date): PlanInput => {
  const furthest = furthestDate(now, now)
  // ISO calendar dates order as text.
  return {
    ...input,
    goalEvents: input.goalEvents.filter((event) => event.date <= furthest),
  }
}

/** A day an approved Season Plan decides, with its Workouts as the Athlete has them. */
export interface DayPlanned {
  readonly date: string
  readonly workouts: readonly KeyedWorkout[]
}

// Named by the key it has, so it keeps its ID in whichever plan holds it.
const keyed = ({ key, workout }: KeyedWorkout): Workout =>
  workout.kind === 'goal-event' ? workout : { ...workout, key }

// A Week's own Training Load leaves Goal Events and mobility out.
const loadOf = (w: Workout) =>
  w.kind === 'goal-event' || w.kind === 'mobility' ? 0 : w.trainingLoad
const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)
const sum = (workouts: readonly Workout[], of: (w: Workout) => number) =>
  workouts.reduce((total, w) => total + of(w), 0)

/**
 * The Draft's plan with each of `days` as the Athlete has it, whole, where
 * the Draft plans it: approving a Draft keeps the days up to today, which may
 * be done or matched, and a later day holding a Workout an Activity carried
 * out, as one moved off today or one an Activity replaced, so it is neither
 * lost nor asked for twice. Each kept Workout keeps its key, so its ID, and
 * each Week's Training Load and minutes move by what it lost and kept, past
 * its ceiling when a kept day holds more, which never refuses the approval,
 * since that load is planned or done already, though a later Proposal may
 * make that Week no heavier; a Week a kept day changed keeps
 * only its reasons that still hold. The same plan when nothing differs.
 */
export const keepingDaysPlanned = (
  plan: SeasonPlan,
  days: readonly DayPlanned[]
): SeasonPlan => {
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  const inWeek = (startsOn: string, date: string) =>
    startsOn <= date && date <= daysBefore(startsOn, -6)
  const drafted = keyedWorkoutsOf(plan).map(keyed)
  const kept = new Map(
    days
      .filter(
        ({ date }) =>
          date >= plan.startsOn &&
          weeks.some((week) => inWeek(week.startsOn, date))
      )
      .map(({ date, workouts }) => [date, workouts.map(keyed)])
  )
  const sameOn = (date: string) =>
    canonical(kept.get(date)) ===
    canonical(drafted.filter((w) => w.date === date))
  if ([...kept.keys()].every(sameOn)) return plan
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map((week) => {
        const lost = week.workouts.filter((w) => kept.has(w.date))
        const back = [...kept]
          .filter(([date]) => inWeek(week.startsOn, date))
          .flatMap(([, workouts]) => workouts)
        if (lost.length === 0 && back.length === 0) return week
        const changed = [...kept.keys()].some(
          (date) => inWeek(week.startsOn, date) && !sameOn(date)
        )
        return {
          ...week,
          // The Draft judged them on the Workouts it filled the Week with.
          reasons: changed
            ? weekReasonsAfterChange(week.reasons)
            : week.reasons,
          // Stable, so each day keeps its Workouts' order.
          workouts: [
            ...week.workouts.filter((w) => !kept.has(w.date)),
            ...back,
          ].toSorted((a, b) =>
            a.date < b.date ? -1 : a.date > b.date ? 1 : 0
          ),
          trainingLoad:
            week.trainingLoad - sum(lost, loadOf) + sum(back, loadOf),
          minutes: week.minutes - sum(lost, minutesOf) + sum(back, minutesOf),
        }
      }),
    })),
  }
}

/** An earlier approved Version's plan and the days it decides, as `daysDecidedBy` reads them. */
export interface PlanDeciding {
  readonly plan: SeasonPlan
  readonly from: string
  readonly until: string
}

type Phase = SeasonPlan['phases'][number]
type Week = Phase['weeks'][number]

// Why an easy Workout is as long as it is, which no longer holds once it is cut.
const LENGTH_CODES: ReadonlySet<string> = new Set([
  'week-load',
  'shortest-session',
  'run-capped',
])

// Whether the time off a Draft's Workout says its day falls in rules out a Sport.
const rulesOut = ({ reasons }: Workout, sport: string): boolean =>
  reasons.some(
    ({ code, params }) =>
      (code === 'restriction' &&
        sport === 'running' &&
        params.restriction !== 'easy-only') ||
      (code === 'sports-still-possible' &&
        !`${params.sports}`.split(',').includes(sport))
  )

/**
 * An easy Workout in the place of today's one that gives way, cut to its
 * minutes, even below the shortest session, since that one is as short; null
 * when it is not easy or would still be heavier. Its load is the Draft's own a
 * minute, so the phone, which has no bands, gets the same.
 */
const easyFor = (from: KeyedWorkout, easy: Workout): KeyedWorkout | null => {
  if (
    !('main' in from.workout) ||
    easy.kind !== 'easy' ||
    'repeats' in easy.main
  )
    return null
  const { minutes, trainingLoad } = from.workout
  const cut =
    easy.minutes <= minutes
      ? easy
      : {
          ...easy,
          minutes,
          trainingLoad: Math.round(
            (easy.trainingLoad * minutes) / easy.minutes
          ),
          main: { ...easy.main, minutes },
          reasons: easy.reasons.filter(({ code }) => !LENGTH_CODES.has(code)),
        }
  return cut.trainingLoad <= trainingLoad
    ? { key: from.key, workout: cut }
    : null
}

/**
 * Today as approving a Draft leaves it while nothing today is done, from
 * the Workouts approved Versions plan on it: so time off from today, or a
 * Sport it rules out, reaches today, yet today never gets harder, as for a
 * Proposal. A Workout the Draft leaves out of today leaves, one it plans in
 * place no heavier takes the Draft's form, and any other keeps its own, save a
 * hard one, which gives way to an easy one of its Sport, cut to its minutes. A
 * hard one whose Sport the Draft has no Workout left for gives way to an easy
 * one of another Sport, or leaves, and so does an easy or long one whose Sport
 * time off rules out today. Of the Draft's new Workouts, only easy ones
 * arrive, while today's Training Load and minutes stay within what it held. A
 * Goal Event stays as it is.
 */
export const todayAsDrafted = (
  planned: DayPlanned,
  draft: SeasonPlan
): DayPlanned => {
  const drafted = keyedWorkoutsOf(draft).filter(
    ({ workout }) => workout.date === planned.date
  )
  const draftedAs = new Map(drafted.map((each) => [each.key, each]))
  const held = new Set(planned.workouts.map(({ key }) => key))
  // A hard one, and an easy or long one in a Sport today's time off rules out.
  const givesWay = ({ workout }: KeyedWorkout) =>
    workout.kind === 'hard' ||
    ((workout.kind === 'easy' || workout.kind === 'long') &&
      drafted.some((each) => rulesOut(each.workout, workout.sport)))
  // The Draft's Workouts one may still give way to: not one in the place of a Workout of today that stays.
  const left = new Map(
    drafted
      .filter(({ key }) =>
        planned.workouts.every((each) => each.key !== key || givesWay(each))
      )
      .map(({ key, workout }) => [key, workout])
  )
  const placed = new Map<string, KeyedWorkout>()
  for (const { key, workout } of planned.workouts) {
    const as = draftedAs.get(key)
    if (as === undefined || !noHeavier(workout, as.workout)) continue
    placed.set(key, as)
    left.delete(key)
  }
  const inSport = (sport: Workout['sport']) =>
    [...left.values()].some((each) => each.sport === sport)
  const giveWay = (sameSport: boolean) => {
    for (const each of planned.workouts) {
      const { sport } = each.workout
      if (placed.has(each.key) || !givesWay(each)) continue
      if (!sameSport && inSport(sport)) continue
      for (const [key, workout] of left) {
        const easy = easyFor(each, workout)
        if (easy === null || (workout.sport === sport) !== sameSport) continue
        placed.set(each.key, easy)
        left.delete(key)
        break
      }
    }
  }
  // The same Sport first for each, so none loses its own Sport's easy Workout to another.
  giveWay(true)
  giveWay(false)
  const stays = planned.workouts.flatMap((each) => {
    const { key, workout } = each
    if (workout.kind === 'goal-event') return [each]
    const as = placed.get(key)
    if (as !== undefined) return [as]
    if (!draftedAs.has(key)) return []
    return givesWay(each) && !inSport(workout.sport) ? [] : [each]
  })
  const size = (workouts: readonly KeyedWorkout[]) => ({
    load: sum(
      workouts.map(({ workout }) => workout),
      loadOf
    ),
    minutes: sum(
      workouts.map(({ workout }) => workout),
      minutesOf
    ),
  })
  const most = size(planned.workouts)
  const workouts = drafted
    .filter(
      ({ key, workout }) =>
        !held.has(key) && left.has(key) && workout.kind === 'easy'
    )
    .reduce((day, each) => {
      const next = size([...day, each])
      return next.load <= most.load && next.minutes <= most.minutes
        ? [...day, each]
        : day
    }, stays)
  return { date: planned.date, workouts }
}

/**
 * The Season Plan as the Athlete has it: the current Version's plan, with
 * each day before its first as the Version current then planned it, so
 * approving a Draft never takes the plan's past away. `earlier` are the
 * Versions deciding those days; only those reaching the current one's first
 * day without a gap count, since one before a gap is an earlier season. A
 * Week split between two keeps the later one's Week with the earlier one's
 * days put back, as approving keeps a day; a Phase split between two counts
 * as one when both are of the same kind, so a Draft approved in the middle
 * of Base carries on its weeks. Each Workout keeps its key, so its ID.
 */
export const withPastDays = (
  plan: SeasonPlan,
  earlier: readonly PlanDeciding[]
): SeasonPlan => {
  const chain: PlanDeciding[] = []
  let next = plan.startsOn
  for (const each of earlier.toSorted((a, b) => (a.from < b.from ? 1 : -1)))
    if (each.until === daysBefore(next, 1)) {
      chain.unshift(each)
      next = each.from
    }
  if (chain.length === 0) return plan
  const sources = [
    ...chain,
    { plan, from: plan.startsOn, until: '9999-12-31' },
  ].map(({ plan: source, from, until }) => {
    const keyedWorkouts = new Map(
      keyedWorkoutsOf(source).map((each) => [each.workout, keyed(each)])
    )
    return { source, from, until, keyedWorkouts }
  })
  // Each Week by its Monday, with the Phase it belongs to: the latest Version deciding any of its days.
  const weeks = new Map<string, { week: Week; at: string; kind: string }>()
  sources.forEach(({ source, from, until, keyedWorkouts }, index) => {
    source.phases.forEach((phase, phaseAt) => {
      for (const week of phase.weeks) {
        if (week.startsOn > until || daysBefore(week.startsOn, -6) < from)
          continue
        const decides = (w: Workout) => from <= w.date && w.date <= until
        const own = week.workouts.filter(decides)
        const lost = week.workouts.filter((w) => !decides(w))
        const before = weeks.get(week.startsOn)?.week.workouts ?? []
        const workouts = [...before, ...own].map(
          (w) => keyedWorkouts.get(w) ?? w
        )
        weeks.set(week.startsOn, {
          week: {
            ...week,
            reasons:
              before.length === 0 && lost.length === 0
                ? week.reasons
                : weekReasonsAfterChange(week.reasons),
            workouts,
            trainingLoad:
              week.trainingLoad - sum(lost, loadOf) + sum(before, loadOf),
            minutes:
              week.minutes - sum(lost, minutesOf) + sum(before, minutesOf),
          },
          at: `${index}/${phaseAt}`,
          kind: phase.kind,
        })
      }
    })
  })
  const phaseOf = new Map<string, Phase>(
    sources.flatMap(({ source }, index) =>
      source.phases.map((phase, at) => [`${index}/${at}`, phase] as const)
    )
  )
  const phases: Phase[] = []
  let last: string | null = null
  for (const [monday, { week, at, kind }] of [...weeks].toSorted(([a], [b]) =>
    a < b ? -1 : 1
  )) {
    const phase = phaseOf.get(at)
    if (phase === undefined) continue
    const sunday = daysBefore(monday, -6)
    const open = phases.at(-1)
    if (open !== undefined && (last === at || open.kind === kind)) {
      phases[phases.length - 1] = {
        ...open,
        endsOn: phase.endsOn < sunday ? phase.endsOn : sunday,
        weeks: [...open.weeks, week],
        reasons: phase.reasons,
      }
    } else
      phases.push({
        ...phase,
        startsOn: phase.startsOn > monday ? phase.startsOn : monday,
        endsOn: phase.endsOn < sunday ? phase.endsOn : sunday,
        weeks: [week],
      })
    last = at
  }
  return { ...plan, startsOn: chain[0]?.from ?? plan.startsOn, phases }
}

// Fixed, so approving the same Draft always names the same Version.
const KEPT_NAMESPACE = '3d8a6f2e-91c4-4b7a-a5d0-6e2f9c1b8a47'

/** The ID of the Version approving a Draft makes when it keeps days the Draft planned differently. */
export const keptIdOf = (draftId: string): string =>
  uuidv5(draftId, KEPT_NAMESPACE)

// Fixed, so approving the same Draft always names the same Draft after it.
const AFTER_APPROVAL_NAMESPACE = '9a51c7e0-4f2d-4e86-b3a9-0d7c5e1f2b64'

/** The ID of the Draft approving a Draft makes: on top of the Version it approved, when the inputs moved on since, or in its place, when it waited too long. */
export const draftAfterApprovalIdOf = (draftId: string): string =>
  uuidv5(draftId, AFTER_APPROVAL_NAMESPACE)
