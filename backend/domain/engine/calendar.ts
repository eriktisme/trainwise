import { dayNumber, WEEKDAYS, weekdayIndex } from './days'
import type {
  Availability,
  EnduranceSport,
  GoalEvent,
  Interruption,
  Restriction,
} from './inputs'
import { confirmRace, limitOf } from './pain'
import { type Reason, reason } from './plan'
import {
  DAY_BEFORE_EVENT_MOST_MINUTES,
  ENDURANCE_SPORTS,
  isMedical,
  RESTRICTED_MOST_MINUTES,
  restartDays,
  runningRestAfter,
  stillTrains,
} from './rules'
import { easyDaysAfter } from './time-off-return'

/** What one day allows, before a Week is filled. */
export interface DayRule {
  readonly n: number
  /** Workouts the day may hold: none, one, or two on a double day. */
  readonly slots: number
  readonly sports: readonly EnduranceSport[]
  readonly hard: boolean
  readonly long: boolean
  readonly strength: boolean
  /** Whether a mobility session may come: a preferred day with no Goal Event, off or Restriction other than easy-only. */
  readonly mobility: boolean
  /** On or after the day the plan starts. */
  readonly started: boolean
  /** One of the Athlete's days within the plan, whatever time off or a Goal Event does to it. */
  readonly preferred: boolean
  /** Why time off or a Goal Event keeps strength off this day, which a Week without strength names; null when nothing does. */
  readonly strengthOut: Reason | null
  readonly mostMinutes: number | null
  readonly events: readonly GoalEvent[]
  /** Under an Interruption, so it counts towards the restart. */
  readonly interrupted: boolean
  /** Nothing at all may be planned, because of an Interruption. */
  readonly off: boolean
  /** Why a Workout on this day is shaped as it is. */
  readonly reasons: readonly Reason[]
  /** Why a Goal Event on this day asks the Athlete to confirm they still race: the pain it falls inside. */
  readonly confirm: readonly Reason[]
}

const RESTRICTED_SPORTS: Readonly<
  Record<Exclude<Restriction, 'no-training'>, readonly EnduranceSport[]>
> = {
  // Running is out, and a Restriction plans only easy work, so it leaves easy cycling.
  'no-running': ['cycling'],
  'easy-only': ['running', 'cycling'],
  'easy-cycling-only': ['cycling'],
}

export const covers = (interruption: Interruption, n: number): boolean =>
  dayNumber(interruption.startsOn) <= n &&
  (interruption.endsOn === null || n <= dayNumber(interruption.endsOn))

export interface CalendarInput {
  readonly startsOn: number
  readonly availability: Availability
  readonly interruptions: readonly Interruption[]
  readonly goalEvents: readonly GoalEvent[]
  readonly sports: readonly EnduranceSport[]
  /** Whether the plan holds strength at all. */
  readonly strength: boolean
}

export const dayRule = (input: CalendarInput, n: number): DayRule => {
  const { availability, interruptions, goalEvents, sports } = input
  const weekday = WEEKDAYS[weekdayIndex(n)]
  const preferred = availability.preferredDays.some((d) => d.day === weekday)
  const double = preferred && availability.doubleDays.some((d) => d === weekday)
  let slots = n < input.startsOn ? 0 : preferred ? (double ? 2 : 1) : 0
  let allowed: readonly EnduranceSport[] = sports
  let hard = true
  let long = true
  // The plan decides whether a Week has strength at all; a day only rules it out.
  let strength = true
  let strengthOut: Reason | null = null
  let mobility = true
  let mostMinutes: number | null = null
  let interrupted = false
  let off = false
  const reasons: Reason[] = []

  const covering = interruptions.filter((each) => covers(each, n))
  if (covering.length > 0) {
    interrupted = true
    const untilCleared = covering.find((each) => each.endsOn === null)
    const stopping = covering.find(
      (each) =>
        (each.restriction === null && !stillTrains(each)) ||
        each.restriction === 'no-training'
    )
    const away = untilCleared ?? stopping
    const restricted = covering.filter((each) => each.restriction !== null)
    const limiting = covering.filter(stillTrains)
    // Only the Sports every limiting time off still allows.
    const possible = (sport: EnduranceSport): boolean =>
      limiting.every((each) => each.stillPossible?.includes(sport) === true)
    if (away !== undefined) {
      off = true
      strengthOut = reason('strength-time-off', {
        ...limitOf(away),
        kind: away.type,
      })
    } else if (restricted.length === 0) {
      // The Athlete is healthy and keeps training, only in the Sports Still Possible and never in one they do not train, so the day counts as no time off.
      interrupted = false
      allowed = sports.filter(possible)
      for (const each of limiting)
        reasons.push(
          reason('sports-still-possible', {
            interruption: each.id,
            kind: each.type,
            sports: allowed.join(','),
          })
        )
      // Away from home a day holds one session; gear out of use leaves the Athlete's days as they are.
      if (limiting.some((each) => each.type !== 'gear'))
        slots = Math.min(slots, 1)
    } else {
      let only: readonly EnduranceSport[] = ENDURANCE_SPORTS.filter(possible)
      let short = false
      for (const each of restricted) {
        const restriction = each.restriction as Exclude<
          Restriction,
          'no-training'
        >
        only = only.filter((sport) =>
          RESTRICTED_SPORTS[restriction].includes(sport)
        )
        if (restriction !== 'easy-only') {
          short = true
          mobility = false
        }
        reasons.push(reason('restriction', { ...limitOf(each), restriction }))
      }
      // The Athlete's own Sports where the Restriction allows them, or else what it allows, such as cycling for a runner; time off with Sports Still Possible never brings in another.
      const own = only.filter((sport) => sports.includes(sport))
      allowed = own.length > 0 || limiting.length > 0 ? own : only
      for (const sport of allowed)
        if (!sports.includes(sport))
          reasons.push(reason('cross-training', { sport }))
      hard = false
      long = false
      strength = false
      const [first] = covering
      if (first !== undefined)
        strengthOut = reason('strength-time-off', {
          ...limitOf(first),
          kind: first.type,
        })
      // One session a day while the body recovers, even on a double day.
      slots = Math.min(slots, 1)
      if (short) mostMinutes = RESTRICTED_MOST_MINUTES
    }
  } else {
    for (const each of interruptions) {
      if (each.endsOn === null) continue
      const end = dayNumber(each.endsOn)
      const length = end - dayNumber(each.startsOn) + 1
      const easyDays = easyDaysAfter(each, length)
      if (n > end && n <= end + easyDays) {
        hard = false
        if (isMedical(each) && n <= end + restartDays(each, length)) {
          long = false
          strength = false
          strengthOut ??= reason('strength-time-off', {
            ...limitOf(each),
            kind: each.type,
          })
        }
        reasons.push(
          reason('easy-restart', { ...limitOf(each), days: easyDays })
        )
      }
    }
  }

  const events = goalEvents.filter((event) => dayNumber(event.date) === n)
  if (events.length > 0) slots = 0
  for (const event of goalEvents) {
    const date = dayNumber(event.date)
    const before = date - n
    const after = n - date
    // How many days around a race stay easy is our choice, after Pfitzinger and Douglas's race weeks.
    const major = event.priority !== 'C'
    if (before === 1) {
      hard = false
      long = false
      strength = false
      strengthOut ??= reason('strength-around-goal-event', {
        goalEvent: event.id,
      })
      mostMinutes = Math.min(
        mostMinutes ?? DAY_BEFORE_EVENT_MOST_MINUTES,
        DAY_BEFORE_EVENT_MOST_MINUTES
      )
      reasons.push(
        reason('around-goal-event', { goalEvent: event.id, days: -1 })
      )
    } else if (before === 2 && major) {
      hard = false
      long = false
      reasons.push(
        reason('around-goal-event', { goalEvent: event.id, days: -2 })
      )
    }
    const easyAfter = event.priority === 'A' ? 3 : 1
    if (after >= 1 && after <= runningRestAfter(event)) {
      allowed = allowed.filter((sport) => sport !== 'running')
      if (after > easyAfter)
        reasons.push(
          reason('around-goal-event', { goalEvent: event.id, days: after })
        )
    }
    if (after >= 1 && after <= easyAfter) {
      hard = false
      long = false
      strength = false
      strengthOut ??= reason('strength-around-goal-event', {
        goalEvent: event.id,
      })
      reasons.push(
        reason('around-goal-event', { goalEvent: event.id, days: after })
      )
    }
  }

  if (off) {
    slots = 0
    allowed = []
  }
  // A gym keeps the slot as it did before 1.9.0, so an Athlete with one who chose no strength plans as before.
  if (
    allowed.length === 0 &&
    !(strength && (input.strength || availability.gymAccess))
  )
    slots = 0

  return {
    n,
    slots,
    sports: allowed,
    hard: hard && !off,
    long: long && !off,
    strength: strength && !off,
    mobility:
      mobility &&
      !off &&
      events.length === 0 &&
      n >= input.startsOn &&
      preferred,
    started: n >= input.startsOn,
    preferred: n >= input.startsOn && preferred,
    strengthOut,
    mostMinutes,
    events,
    interrupted,
    off,
    reasons,
    confirm: events.length === 0 ? [] : covering.map(confirmRace),
  }
}
