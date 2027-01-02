import type { Forecast } from '@/domain/engine'

import { addDays, mondayOf } from './clock'
import type { Observation } from './observations'

/*
 * Whether each Insight was kept open on exactly the mornings its rule held,
 * and raised once for each thing it noticed. Each rule is restated here from
 * what the season shows, with its limits written out, so a change to the
 * engine's own fails here rather than moving the check with it.
 */

const FATIGUE_WEEKS = 4
const FATIGUE_RISE = 1.1
const LOW_MORNINGS = 3
const MISSED_DAYS = 28
const MISSED_ON_WEEKDAY = 3
const FORECAST_WEEKS_BACK = 4
const FORECAST_SLOWER = 1.02
const GRACE_DAYS = 7
const WIN_DAYS = 7

// Wins the season cannot restate, since it observes no Phases, done Workouts, today ranges or Best Efforts; the engine's unit tests hold their rules, and insightsOnce still holds each to once.
const WINS_NOT_JUDGED = [
  'forecast-reached-target',
  'forecast-narrowed',
  'milestone-reached',
  'phase-completed',
  'new-best',
]

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

const weekdayName = (day: string) =>
  WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? ''

interface Breach {
  readonly week: string
  readonly day: string | null
  readonly evidence: string
}

const at = (day: string, evidence: string): Breach => ({
  week: mondayOf(day),
  day,
  evidence,
})

/** What should be open on a morning, as `kind subject`, and the kinds the season cannot judge that morning. */
interface Morning {
  readonly day: string
  readonly expected: Set<string>
  readonly unknown: Set<string>
}

const fatigueOn = (
  day: string,
  sundays: ReadonlyMap<string, number>
): boolean | null => {
  const last = addDays(mondayOf(day), -1)
  const values = Array.from({ length: FATIGUE_WEEKS + 1 }, (_, i) =>
    sundays.get(addDays(last, -7 * (FATIGUE_WEEKS - i)))
  )
  if (values.some((each) => each === undefined)) return null
  const fatigue = values as number[]
  const [first, final] = [fatigue[0] ?? 0, fatigue.at(-1) ?? 0]
  return (
    first > 0 &&
    fatigue.every((each, i) => i === 0 || each > (fatigue[i - 1] ?? 0)) &&
    final >= first * FATIGUE_RISE
  )
}

const lowOn = (day: string, judged: ReadonlyMap<string, string | null>) => {
  let n = 0
  while (
    ['go-easier', 'easy-only'].includes(judged.get(addDays(day, -n)) ?? '')
  )
    n += 1
  return n >= LOW_MORNINGS
}

const missedOn = (day: string, missed: ReadonlyMap<string, string>) => {
  const dates = [...missed.values()].filter(
    (date) => addDays(day, -MISSED_DAYS) <= date && date < day
  )
  return WEEKDAYS.filter((weekday) => {
    const count = dates.filter((date) => weekdayName(date) === weekday).length
    return count >= MISSED_ON_WEEKDAY && count * 2 >= dates.length
  })
}

const driftingOn = (
  day: string,
  weeks: ReadonlyMap<string, ReadonlyMap<string, Forecast>>,
  ahead: readonly string[]
) =>
  ahead.filter((goalEventId) => {
    const own = [...(weeks.get(goalEventId) ?? new Map<string, Forecast>())]
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([, forecast]) => forecast)
    const latest = own.at(-1)
    const back = addDays(mondayOf(day), -7 * FORECAST_WEEKS_BACK)
    const was = [...(weeks.get(goalEventId) ?? new Map<string, Forecast>())]
      .filter(
        ([weekOf, forecast]) => weekOf <= back && forecast.kind === 'range'
      )
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .at(-1)?.[1]
    if (latest?.kind !== 'range' || was?.kind !== 'range') return false
    const likely = latest.onTheDay.likelySeconds
    return (
      likely >= was.onTheDay.likelySeconds * FORECAST_SLOWER &&
      latest.targets.some(
        ({ target }) => target.kind === 'time' && target.seconds < likely
      )
    )
  })

/** Each morning the athlete opened the app, what should be open then, from what the season showed by then. */
const mornings = (
  observations: readonly Observation[],
  goalEvents: readonly { readonly id: string; readonly date: string }[]
): Morning[] => {
  const judged = new Map<string, string | null>()
  const missed = new Map<string, string>()
  const sundays = new Map<string, number>()
  const weeks = new Map<string, Map<string, Forecast>>()
  const thresholds = new Map<string, Set<string>>()
  for (const o of observations)
    if (o.kind === 'threshold')
      thresholds.set(
        o.day,
        new Set([
          ...(thresholds.get(o.day) ?? []),
          `${o.proposal.sport}:${o.proposal.measure}`,
        ])
      )
  const approved = new Map<string, string>()
  const found: Morning[] = []
  for (const o of observations) {
    if (
      o.kind === 'threshold' &&
      o.answer === 'approved' &&
      o.outcome === 'accepted' &&
      o.proposal.current !== null &&
      o.proposal.likely > o.proposal.current
    )
      approved.set(o.proposal.id, o.day)
    if (o.kind === 'missed')
      if (o.missed) missed.set(o.workoutId, o.date)
      else missed.delete(o.workoutId)
    else if (o.kind === 'week' && o.condition !== null)
      sundays.set(o.endsOn, o.condition.fatigue)
    else if (o.kind === 'forecast')
      weeks.set(
        o.goalEventId,
        new Map(weeks.get(o.goalEventId)).set(mondayOf(o.day), o.forecast)
      )
    if (o.kind !== 'readiness') continue
    // The Update follows the morning's Readiness, as the athlete opens the app.
    judged.set(o.day, o.readiness.judgement)
    const expected = new Set<string>()
    const unknown = new Set<string>(WINS_NOT_JUDGED)
    for (const [id, on] of approved)
      if (on > addDays(o.day, -WIN_DAYS)) expected.add(`threshold-up ${id}`)
    const fatigue = fatigueOn(o.day, sundays)
    if (fatigue === null) unknown.add('fatigue-rising')
    else if (fatigue) expected.add('fatigue-rising fatigue')
    for (const subject of thresholds.get(o.day) ?? [])
      expected.add(`threshold-moved ${subject}`)
    const ahead = goalEvents
      .filter(({ date }) => date >= o.day)
      .map(({ id }) => id)
    for (const goalEventId of driftingOn(o.day, weeks, ahead))
      expected.add(`forecast-drifting ${goalEventId}`)
    for (const weekday of missedOn(o.day, missed))
      expected.add(`missed-workouts-pattern ${weekday}`)
    if (lowOn(o.day, judged)) expected.add('low-readiness-mornings readiness')
    found.push({ day: o.day, expected, unknown })
  }
  return found
}

const keyOf = (o: Extract<Observation, { kind: 'insight' }>) =>
  `${o.insight.kind} ${o.insight.subject}`

/** An Insight open on exactly the mornings its rule held, as the season showed it then. */
export const insightsWhereNoticed = (
  observations: readonly Observation[],
  goalEvents: readonly { readonly id: string; readonly date: string }[]
): Breach[] => {
  const changes = new Map<string, Extract<Observation, { kind: 'insight' }>[]>()
  for (const o of observations)
    if (o.kind === 'insight')
      changes.set(o.day, [...(changes.get(o.day) ?? []), o])
  const open = new Set<string>()
  const breaches: Breach[] = []
  for (const { day, expected, unknown } of mornings(observations, goalEvents)) {
    for (const o of changes.get(day) ?? [])
      if (o.change === 'passed') open.delete(keyOf(o))
      else open.add(keyOf(o))
    for (const key of expected)
      if (!open.has(key))
        breaches.push(at(day, `${key} held, with no Insight open`))
    for (const key of open)
      if (!expected.has(key) && !unknown.has(key.split(' ')[0] ?? ''))
        breaches.push(at(day, `${key} open, where its rule did not hold`))
  }
  return breaches
}

/** No Insight raised for what one already open notices, or for what one noticed within GRACE_DAYS of passing. */
export const insightsOnce = (
  observations: readonly Observation[]
): Breach[] => {
  const open = new Set<string>()
  const passedOn = new Map<string, string>()
  const ids = new Set<string>()
  const breaches: Breach[] = []
  for (const o of observations) {
    if (o.kind !== 'insight') continue
    const key = keyOf(o)
    if (o.change === 'passed') {
      open.delete(key)
      passedOn.set(key, o.day)
      continue
    }
    if (o.change === 'raised') {
      const passed = passedOn.get(key)
      if (open.has(key) || ids.has(o.insight.id))
        breaches.push(at(o.day, `${key} raised again while it was open`))
      else if (passed !== undefined && passed >= addDays(o.day, -GRACE_DAYS))
        breaches.push(
          at(
            o.day,
            `${key} raised again, ${passed} it passed, within ${GRACE_DAYS} days`
          )
        )
      ids.add(o.insight.id)
    }
    open.add(key)
  }
  return breaches
}
