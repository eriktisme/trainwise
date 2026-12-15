import type { Href } from 'expo-router'

import {
  clockFor,
  formatDayOfYear,
  formatPaceOfSpeed,
  formatPower,
  formatRaceTime,
  formatRecentDay,
  keepTogether,
} from '@/format/format'
import type { IconName } from '@/ui/icon'

import type { InsightInputs, InsightRow } from './rows'

/** What an Insight opens while what it suggests still waits on this phone. */
export interface InsightOpens {
  readonly kind: 'proposal' | 'threshold-proposal'
  readonly id: string
  /** "See the easier day". */
  readonly label: string
  readonly route: Href
}

/** An Insight in words, from its reason code and numbers. */
export interface InsightView {
  readonly id: string
  readonly icon: IconName
  /** "3 low mornings in a row". */
  readonly title: string
  /** "Readiness has said go easier or easy only every morning since Saturday." */
  readonly body: string
  /** The numbers behind it, each with what it counts. */
  readonly stats: readonly { readonly value: string; readonly label: string }[]
  /** Where it was noticed from, and when it passes. */
  readonly why: string
  /** The line under its title in a list, such as "Since Saturday". */
  readonly short: string
  /** What asking the Coach about it sends. */
  readonly question: string
  /** "Noticed today", or the day it was raised. */
  readonly noticed: string
  readonly opens: InsightOpens | undefined
  /** Said in place of the link once what it suggested no longer waits. */
  readonly gone: string | undefined
}

/** What the phone holds that an Insight's words and link depend on. */
export interface InsightContext {
  /** The Proposals waiting for an answer on this phone. */
  readonly proposals: ReadonlySet<string>
  /** The Threshold Proposals waiting for an answer on this phone. */
  readonly thresholdProposals: ReadonlySet<string>
  readonly goalEventName: (id: string) => string | undefined
  readonly today: Date
}

type Params = InsightRow['reason']['params']

// A day as the engine writes it, YYYY-MM-DD, at midnight on the phone's clock.
const dateOf = (day: string): Date => {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

const numberOf = (params: Params, key: string): number | undefined => {
  const value = params[key]
  return typeof value === 'number' ? value : undefined
}

const wordOf = (params: Params, key: string): string | undefined => {
  const value = params[key]
  return typeof value === 'string' ? value : undefined
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

const counted = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

// "since Saturday", "since yesterday" or "since 3 December".
const sinceDay = (day: Date, today: Date) => {
  const said = formatRecentDay(day, today)
  return said === 'Today' || said === 'Yesterday' ? said.toLowerCase() : said
}

interface Words {
  readonly icon: IconName
  readonly title: string
  readonly body: string
  readonly stats: InsightView['stats']
  readonly why: string
  readonly short: string
  readonly opensLabel: string
}

const lowMornings = (params: Params, today: Date): Words | undefined => {
  const days = numberOf(params, 'days')
  const since = wordOf(params, 'since')
  const easyOnly = numberOf(params, 'easyOnly') ?? 0
  if (days === undefined || since === undefined) return undefined
  const from = sinceDay(dateOf(since), today)
  return {
    icon: 'go-easier',
    title: `${days} low mornings in a row`,
    body: `Readiness has said go easier or easy only every morning since ${from}.`,
    stats: [
      { value: `${days}`, label: 'mornings in a row' },
      { value: `${easyOnly}`, label: 'easy only' },
    ],
    why: 'Noticed from your Readiness each morning. It passes after a morning that is ready.',
    short: `Since ${from}`,
    opensLabel: 'See the easier day',
  }
}

const fatigueRising = (params: Params, today: Date): Words | undefined => {
  const weeks = numberOf(params, 'weeks')
  const from = numberOf(params, 'from')
  const to = numberOf(params, 'to')
  const through = wordOf(params, 'through')
  if (
    weeks === undefined ||
    from === undefined ||
    to === undefined ||
    through === undefined
  )
    return undefined
  const sunday = formatDayOfYear(dateOf(through), today)
  const change = `${Math.round(from)} → ${Math.round(to)}`
  return {
    icon: 'analytics',
    title: `Fatigue has risen ${weeks} weeks in a row`,
    body: `It went from ${Math.round(from)} to ${Math.round(to)} by Sunday ${sunday}, higher at the end of every week.`,
    stats: [
      { value: change, label: 'Fatigue' },
      { value: `${weeks}`, label: 'weeks rising' },
    ],
    why: 'Noticed from your Training Load. Your plan eases every fourth week, so Fatigue rising this long is more than it planned. It passes once Fatigue stops rising.',
    short: `${change} by ${sunday}`,
    opensLabel: 'See the change to your plan',
  }
}

const MEASURES: Readonly<Record<string, string>> = {
  'running:pace': 'run threshold pace',
  'cycling:power': 'threshold power',
}

const thresholdMoved = (params: Params): Words | undefined => {
  const sport = wordOf(params, 'sport')
  const measure = wordOf(params, 'measure')
  const current = numberOf(params, 'current')
  const likely = numberOf(params, 'likely')
  const days = numberOf(params, 'days')
  const name = MEASURES[`${sport}:${measure}`]
  if (
    name === undefined ||
    current === undefined ||
    likely === undefined ||
    days === undefined
  )
    return undefined
  const format = measure === 'power' ? formatPower : formatPaceOfSpeed
  const change = `${format(current)} → ${format(likely)}`
  const sessions = sport === 'running' ? 'runs' : 'rides'
  return {
    icon: 'analytics',
    title: `Your ${name} may have moved`,
    body: `Your ${sessions} on ${counted(days, 'day', 'days')} point to ${format(likely)}, while your plan still uses ${format(current)}.`,
    stats: [
      { value: change, label: name },
      { value: `${days}`, label: days === 1 ? 'day shows it' : 'days show it' },
    ],
    why: 'Every workout is set from your Thresholds, so one left behind sets them too easy or too hard. It passes once you answer the new Threshold.',
    short: change,
    opensLabel: 'See the new Threshold',
  }
}

const forecastSlower = (
  params: Params,
  goalEventName: InsightContext['goalEventName']
): Words | undefined => {
  const goalEvent = wordOf(params, 'goalEvent')
  const which = wordOf(params, 'which')
  const target = numberOf(params, 'targetSeconds')
  const likely = numberOf(params, 'likelySeconds')
  const was = numberOf(params, 'wasSeconds')
  if (
    goalEvent === undefined ||
    target === undefined ||
    likely === undefined ||
    was === undefined
  )
    return undefined
  const clock = clockFor([target, likely, was])
  const name = goalEventName(goalEvent) ?? 'Your Goal Event'
  const kind = which === 'stretch' ? 'stretch Target' : 'Target'
  return {
    icon: 'clock',
    title: `${name} is drifting slower`,
    body: `Likely ${formatRaceTime(likely, clock)} now, from ${formatRaceTime(was, clock)} four weeks ago. That misses your ${kind} of ${formatRaceTime(target, clock)}.`,
    stats: [
      { value: formatRaceTime(likely, clock), label: 'likely now' },
      { value: formatRaceTime(target, clock), label: kind },
    ],
    why: 'Noticed from your weekly Forecasts. It passes once the likely result meets the Target again.',
    short: `Likely ${formatRaceTime(likely, clock)}, misses ${formatRaceTime(target, clock)}`,
    opensLabel: 'See the change to your plan',
  }
}

const weekdayMissed = (params: Params): Words | undefined => {
  const weekday = wordOf(params, 'weekday')
  const missed = numberOf(params, 'missed')
  const all = numberOf(params, 'allMissed')
  const days = numberOf(params, 'days')
  if (
    weekday === undefined ||
    missed === undefined ||
    all === undefined ||
    days === undefined
  )
    return undefined
  const day = capital(weekday)
  return {
    icon: 'plan',
    title: `${day}s keep getting missed`,
    body: `${missed} of your ${all} Missed Workouts in the last ${days} days were on a ${day}.`,
    stats: [
      { value: `${missed} of ${all}`, label: `missed on ${day}` },
      { value: `${days}`, label: 'days' },
    ],
    why: `A day missed again and again says your plan and your week disagree. It passes once ${day}s stop being missed.`,
    short: `${missed} of ${all} missed`,
    opensLabel: `See the change for ${day}s`,
  }
}

const wordsOf = (
  { reason }: InsightRow,
  { today, goalEventName }: InsightContext
): Words | undefined => {
  switch (reason.code) {
    case 'low-mornings-in-a-row':
      return lowMornings(reason.params, today)
    case 'fatigue-rose-weekly':
      return fatigueRising(reason.params, today)
    case 'threshold-likely-moved':
      return thresholdMoved(reason.params)
    case 'forecast-slower':
      return forecastSlower(reason.params, goalEventName)
    case 'weekday-missed':
      return weekdayMissed(reason.params)
    default:
      return undefined
  }
}

const ROUTES = {
  proposal: (id: string): Href => `/proposal/${id}?from=Coach`,
  'threshold-proposal': (id: string): Href => `/threshold-proposal/${id}`,
} as const

const isKnown = (kind: string): kind is keyof typeof ROUTES => kind in ROUTES

/**
 * An Insight in words, or undefined for a reason this build has no words
 * for, which is left out. It opens what it suggests only while that waits
 * on this phone; once answered it says so instead. A suggestion of a kind
 * this build cannot open, such as a Scenario, shows without a link.
 */
export const insightView = (
  row: InsightRow,
  context: InsightContext
): InsightView | undefined => {
  const words = wordsOf(row, context)
  if (words === undefined) return undefined
  const { suggests } = row
  const known = suggests !== null && isKnown(suggests.kind)
  const waiting =
    suggests !== null &&
    (suggests.kind === 'proposal'
      ? context.proposals.has(suggests.id)
      : context.thresholdProposals.has(suggests.id))
  const raised = dateOf(row.raisedOn)
  const day = formatRecentDay(raised, context.today)
  return {
    id: row.id,
    icon: words.icon,
    // Large text never breaks inside "3 h 27" or before an arrow.
    title: keepTogether(words.title),
    body: keepTogether(words.body),
    stats: words.stats.map(({ value, label }) => ({
      value: keepTogether(value),
      label,
    })),
    why: words.why,
    short: keepTogether(words.short),
    question: `${words.title}. What does that mean for my training?`,
    noticed: `TrainWise noticed · ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`,
    opens:
      known && waiting && isKnown(suggests.kind)
        ? {
            kind: suggests.kind,
            id: suggests.id,
            label: words.opensLabel,
            route: ROUTES[suggests.kind](suggests.id),
          }
        : undefined,
    gone:
      known && !waiting
        ? 'What it suggested no longer waits for you, so there is nothing to open.'
        : undefined,
  }
}

/** Each Insight that rides on a Proposal waiting for the Athlete, by that Proposal's ID, so it shows and notifies with it. */
export const ridingOn = (
  views: readonly InsightView[]
): ReadonlyMap<string, InsightView> =>
  new Map(
    views.flatMap((view) =>
      view.opens === undefined ? [] : [[view.opens.id, view]]
    )
  )

/** Every Insight on the phone this build has words for, oldest first. */
export const insightViews = (
  { rows, proposals, thresholdProposals, goalEvents }: InsightInputs,
  today: Date
): InsightView[] =>
  rows.flatMap(
    (row) =>
      insightView(row, {
        proposals,
        thresholdProposals,
        goalEventName: (id) => goalEvents.get(id),
        today,
      }) ?? []
  )
