import type { Href } from 'expo-router'

import {
  clockFor,
  formatDayOfYear,
  formatDuration,
  formatLongDay,
  formatPaceOfSpeed,
  formatPower,
  formatRaceTime,
  formatRecentDay,
  keepTogether,
} from '@/format/format'
import { PHASE_NAMES } from '@/plan/season'
import {
  type BestsActivity,
  type BestsSport,
  effortOf,
  effortValue,
  isHidden,
  gainLine,
  MEASURES as BEST_MEASURES,
  measureName,
  newBestsOf,
} from '@/progress/bests'
import type { IconName } from '@/ui/icon'

import type { InsightInputs, InsightRow } from './rows'

/** What an Insight opens while what it suggests still waits on this phone. */
export interface InsightOpens {
  /** A suggestion waiting for an answer, or the Progress section a Win is about. */
  readonly kind: 'proposal' | 'threshold-proposal' | 'section'
  readonly id: string
  /** "See the easier day". */
  readonly label: string
  readonly route: Href
}

/** An Insight in words, from its reason code and numbers. */
export interface InsightView {
  readonly id: string
  readonly icon: IconName
  /** Good news, such as a Threshold that went up, rather than something to watch. */
  readonly win: boolean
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
  /** "TrainWise noticed · today", or "Good news · today" for a Win. */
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
  /** Whether Progress shows Bests, behind their flag, so a new best links to them only then. */
  readonly bestsShown: boolean
  /** The runs and rides on the phone, so a Win about a best the athlete hid changes at once, before TrainWise's next Update. */
  readonly bestsActivities: readonly BestsActivity[]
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
  /** The Progress section a Win is about, which its sheet opens, saying the bell was the way in. */
  readonly section?: { readonly label: string; readonly route: Href }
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
  'running:heart rate': 'run threshold heart rate',
  'cycling:power': 'threshold power',
}

const thresholdMoved = (params: Params): Words | undefined => {
  const sport = wordOf(params, 'sport')
  const measure = wordOf(params, 'measure')
  const current = numberOf(params, 'current')
  const likely = numberOf(params, 'likely')
  const days = numberOf(params, 'days')
  const name = MEASURES[`${sport}:${measure}`]
  if (name === undefined || likely === undefined || days === undefined)
    return undefined
  const format =
    measure === 'power'
      ? formatPower
      : measure === 'pace'
        ? formatPaceOfSpeed
        : (bpm: number) => `${Math.round(bpm)} bpm`
  // Only a first threshold power, which a test alone shows, has none now.
  if (current === undefined)
    return {
      icon: 'analytics',
      title: `Your test found your ${name}`,
      body: `Your threshold test puts it at ${format(likely)}. Once you set it, your rides are planned in watts.`,
      stats: [
        { value: format(likely), label: name },
        { value: '1', label: 'test shows it' },
      ],
      why: 'Every workout is set from your Thresholds, and your rides have none in watts yet. It passes once you answer the new Threshold.',
      short: format(likely),
      opensLabel: 'See the new Threshold',
    }
  const change = `${format(current)} → ${format(likely)}`
  const sessions = sport === 'running' ? 'runs' : 'rides'
  const tested = wordOf(params, 'by') === 'test'
  return {
    icon: 'analytics',
    title: `Your ${name} may have moved`,
    body: tested
      ? `Your threshold test points to ${format(likely)}, while your plan still uses ${format(current)}.`
      : `Your ${sessions} on ${counted(days, 'day', 'days')} point to ${format(likely)}, while your plan still uses ${format(current)}.`,
    stats: [
      { value: change, label: name },
      tested
        ? { value: '1', label: 'test shows it' }
        : {
            value: `${days}`,
            label: days === 1 ? 'day shows it' : 'days show it',
          },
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

// A Win: good news, which holds for a week and suggests nothing to open.
const FORECASTS: Words['section'] = {
  label: 'See your Forecasts',
  route: '/forecasts?from=bell',
}

const winWords = (words: Omit<Words, 'icon' | 'opensLabel'>): Words => ({
  ...words,
  icon: 'celebrate',
  opensLabel: '',
})

const SESSIONS: Readonly<Record<string, string>> = {
  running: 'run',
  cycling: 'ride',
}

const thresholdRaised = (params: Params, today: Date): Words | undefined => {
  const sport = wordOf(params, 'sport')
  const measure = wordOf(params, 'measure')
  const from = numberOf(params, 'from')
  const to = numberOf(params, 'to')
  const on = wordOf(params, 'on')
  const name = MEASURES[`${sport}:${measure}`]
  if (
    name === undefined ||
    from === undefined ||
    to === undefined ||
    on === undefined
  )
    return undefined
  const format = measure === 'power' ? formatPower : formatPaceOfSpeed
  const day = formatRecentDay(dateOf(on), today)
  return winWords({
    title:
      measure === 'power' ? `Your ${name} went up` : `Your ${name} got faster`,
    body: `It moved from ${format(from)} to ${format(to)} when you approved it ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`}. Every workout is now set from it.`,
    stats: [
      { value: format(to), label: `${name} now` },
      { value: format(from), label: 'before' },
    ],
    why: 'Noticed when you approved your new Threshold. It stays here for a week.',
    short: `${format(from)} → ${format(to)}`,
  })
}

const forecastReached = (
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
  return winWords({
    title: `${name} is on ${kind}`,
    body: `Likely ${formatRaceTime(likely, clock)} now, from ${formatRaceTime(was, clock)} the week before. That reaches your ${kind} of ${formatRaceTime(target, clock)} for the first time.`,
    stats: [
      { value: formatRaceTime(likely, clock), label: 'likely now' },
      { value: formatRaceTime(target, clock), label: kind },
    ],
    why: 'Noticed from your weekly Forecasts. It stays here for a week.',
    short: `Likely ${formatRaceTime(likely, clock)}, reaches ${formatRaceTime(target, clock)}`,
    section: FORECASTS,
  })
}

const forecastNarrowed = (
  params: Params,
  goalEventName: InsightContext['goalEventName']
): Words | undefined => {
  const goalEvent = wordOf(params, 'goalEvent')
  const fastest = numberOf(params, 'fastestSeconds')
  const slowest = numberOf(params, 'slowestSeconds')
  const wasFastest = numberOf(params, 'wasFastestSeconds')
  const wasSlowest = numberOf(params, 'wasSlowestSeconds')
  if (
    goalEvent === undefined ||
    fastest === undefined ||
    slowest === undefined ||
    wasFastest === undefined ||
    wasSlowest === undefined
  )
    return undefined
  const clock = clockFor([fastest, slowest, wasFastest, wasSlowest])
  const name = goalEventName(goalEvent) ?? 'Your Goal Event'
  const range = `${formatRaceTime(fastest, clock)} to ${formatRaceTime(slowest, clock)}`
  return winWords({
    title: `${name} is easier to call`,
    body: `If it were today, you would likely finish between ${range}, a narrower range than the ${formatRaceTime(wasFastest, clock)} to ${formatRaceTime(wasSlowest, clock)} of every week before. Only what you do narrows it, such as hard efforts or a race.`,
    stats: [
      { value: range, label: 'range now' },
      {
        value: `${formatRaceTime(wasFastest, clock)} to ${formatRaceTime(wasSlowest, clock)}`,
        label: 'before',
      },
    ],
    why: 'Noticed from your weekly Forecasts. It stays here for a week.',
    short: range,
    section: FORECASTS,
  })
}

const longestDone = (params: Params, today: Date): Words | undefined => {
  const session = SESSIONS[wordOf(params, 'sport') ?? '']
  const minutes = numberOf(params, 'minutes')
  const on = wordOf(params, 'on')
  if (session === undefined || minutes === undefined || on === undefined)
    return undefined
  const duration = formatDuration(minutes * 60)
  const day = formatRecentDay(dateOf(on), today)
  return winWords({
    title: `Your longest ${session} is done`,
    body: `${duration}, the longest ${session} your plan builds to, done ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`}.`,
    stats: [{ value: duration, label: `longest ${session}` }],
    why: `Noticed from the Activity that carried it out. It stays here for a week.`,
    short: `${duration} · ${day}`,
  })
}

const phaseEnded = (params: Params, today: Date): Words | undefined => {
  const phase = PHASE_NAMES[wordOf(params, 'phase') ?? '']
  const startsOn = wordOf(params, 'startsOn')
  const endsOn = wordOf(params, 'endsOn')
  const next = PHASE_NAMES[wordOf(params, 'next') ?? '']
  if (phase === undefined || startsOn === undefined || endsOn === undefined)
    return undefined
  const start = dateOf(startsOn)
  const end = dateOf(endsOn)
  const weeks = Math.round((end.getTime() - start.getTime()) / (7 * 86_400_000))
  const span = `${formatDayOfYear(start, today)} to ${formatDayOfYear(end, today)}`
  return winWords({
    title: `${phase} is done`,
    body:
      next === undefined
        ? `You carried ${phase} through, ${span}.`
        : `You carried ${phase} through, ${span}. ${next} comes next.`,
    stats: [{ value: `${weeks}`, label: `weeks of ${phase}` }],
    why: 'Noticed from the Workouts you carried out in its last Week. It stays here for a week.',
    short: span,
  })
}

const BESTS: Words['section'] = {
  label: 'See your Bests',
  route: '/bests?from=bell',
}

const BESTS_SPORTS: Readonly<Record<string, BestsSport>> = {
  running: 'run',
  cycling: 'ride',
}

const bestSet = (
  params: Params,
  today: Date,
  bestsShown: boolean,
  activities: readonly BestsActivity[]
): Words | undefined => {
  const activityId = wordOf(params, 'activity') ?? ''
  const own = activities.find(({ id }) => id === activityId)
  if (own?.bestsHidden) return undefined
  const sport = BESTS_SPORTS[wordOf(params, 'sport') ?? '']
  const sent = numberOf(params, 'measure')
  // The API echoes a distance as it measured it, such as 21097.50000001, so it is named within a metre.
  const measure =
    sport === undefined || sent === undefined
      ? undefined
      : BEST_MEASURES[sport].find((each) => Math.abs(each - sent) < 1)
  const value = numberOf(params, 'value')
  const was = numberOf(params, 'was')
  const wasOn = wordOf(params, 'wasOn')
  const on = wordOf(params, 'on')
  if (
    sport === undefined ||
    measure === undefined ||
    value === undefined ||
    was === undefined ||
    wasOn === undefined ||
    on === undefined
  )
    return undefined
  // Once the athlete hid the effort it names or the best it beat, the phone's own rule words it at once, or drops it, before TrainWise's next Update.
  const changed =
    (own !== undefined && isHidden(own, measure)) ||
    activities.some(
      (activity) =>
        isHidden(activity, measure) &&
        effortOf(activity, sport, measure) === was
    )
  const fresh = changed
    ? newBestsOf(activities, activityId, today).filter(
        (best) => best.sport === sport
      )
    : []
  const named = fresh.at(-1) ?? {
    sport,
    measure,
    effort: { activityId, at: dateOf(on), value },
    previous: { activityId: '', at: dateOf(wasOn), value: was },
  }
  if (changed && fresh.length === 0) return undefined
  const bests = changed ? fresh.length : (numberOf(params, 'bests') ?? 1)
  const name = measureName(sport, named.measure)
  const day = formatRecentDay(dateOf(on), today)
  const when =
    day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`
  const now = effortValue(sport, named.effort.value)
  const gain = gainLine(named, today)
  // "10 km", but "a half marathon".
  const distance = /^\d/.test(name) ? name : `a ${name}`
  const did =
    sport === 'run'
      ? `covered ${distance} in ${now}`
      : `held ${now} for ${name}`
  return winWords({
    title: sport === 'run' ? `New ${name} best` : `New ${name} power best`,
    body: `Your ${sport} ${when} ${did}, ${gain}.${bests > 1 ? ` That ${sport} set ${bests} new bests in all.` : ''}`,
    stats: [
      { value: now, label: `${name} now` },
      { value: effortValue(sport, named.previous.value), label: 'before' },
    ],
    why: `Noticed from its Best Efforts, against every one of yours over the same ${sport === 'run' ? 'distance' : 'duration'} in the 12 months before it. It stays here for a week.`,
    short: `${now} · ${day}`,
    ...(bestsShown ? { section: BESTS } : {}),
  })
}

const thresholdTestOffered = (
  params: Params,
  today: Date
): Words | undefined => {
  const sport = wordOf(params, 'sport')
  const measure = wordOf(params, 'measure')
  const on = wordOf(params, 'on')
  const days = numberOf(params, 'days')
  const name = MEASURES[`${sport}:${measure}`]
  if (name === undefined || on === undefined) return undefined
  const day = formatLongDay(dateOf(on), today)
  const riding = sport === 'cycling'
  const first = wordOf(params, 'held') === 'none'
  const set =
    days === undefined
      ? `TrainWise does not know when your ${name} was set`
      : `Your ${name} was set ${counted(days, 'day', 'days')} ago`
  return {
    icon: 'analytics',
    title: `Time to test your ${name}`,
    body: first
      ? `Your rides have power, but you have no ${name} yet, so they are planned without watts. A 20-minute test on ${day} would give you one.`
      : `${set}, and your ${riding ? 'rides' : 'runs'} since have not shown where it is now. A ${riding ? '20-minute test' : '30-minute time trial'} on ${day} would.`,
    stats: [
      ...(days === undefined ? [] : [{ value: `${days}`, label: 'days old' }]),
      { value: formatDayOfYear(dateOf(on), today), label: 'test day' },
    ],
    why: first
      ? 'Every ride is set from your threshold power, so without one yours go by heart rate or feel. It passes once you accept or decline it.'
      : 'Every workout is set from your Thresholds, so one left behind sets them too easy or too hard. It passes once you accept or decline it.',
    short: `Test on ${formatDayOfYear(dateOf(on), today)}`,
    opensLabel: 'See the test',
  }
}

const wordsOf = (
  { reason }: InsightRow,
  { today, goalEventName, bestsShown, bestsActivities }: InsightContext
): Words | undefined => {
  switch (reason.code) {
    case 'low-mornings-in-a-row':
      return lowMornings(reason.params, today)
    case 'fatigue-rose-weekly':
      return fatigueRising(reason.params, today)
    case 'threshold-likely-moved':
      return thresholdMoved(reason.params)
    case 'threshold-test-offered':
      return thresholdTestOffered(reason.params, today)
    case 'forecast-slower':
      return forecastSlower(reason.params, goalEventName)
    case 'weekday-missed':
      return weekdayMissed(reason.params)
    case 'threshold-raised':
      return thresholdRaised(reason.params, today)
    case 'forecast-reaches-target':
      return forecastReached(reason.params, goalEventName)
    case 'forecast-range-narrower':
      return forecastNarrowed(reason.params, goalEventName)
    case 'longest-session-done':
      return longestDone(reason.params, today)
    case 'phase-ended':
      return phaseEnded(reason.params, today)
    case 'best-set':
      return bestSet(reason.params, today, bestsShown, bestsActivities)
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
  const recent =
    day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day
  return {
    id: row.id,
    icon: words.icon,
    win: row.win,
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
    noticed: row.win
      ? `Good news · ${recent}`
      : `TrainWise noticed · ${recent}`,
    opens:
      known && waiting && isKnown(suggests.kind)
        ? {
            kind: suggests.kind,
            id: suggests.id,
            label: words.opensLabel,
            route: ROUTES[suggests.kind](suggests.id),
          }
        : words.section === undefined
          ? undefined
          : { kind: 'section', id: row.id, ...words.section },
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
      view.opens === undefined || view.opens.kind === 'section'
        ? []
        : [[view.opens.id, view]]
    )
  )

/** Every Insight on the phone this build has words for, oldest first. */
export const insightViews = (
  {
    rows,
    proposals,
    thresholdProposals,
    goalEvents,
    bestsActivities,
  }: InsightInputs,
  today: Date,
  bestsShown: boolean
): InsightView[] =>
  rows.flatMap(
    (row) =>
      insightView(row, {
        proposals,
        thresholdProposals,
        goalEventName: (id) => goalEvents.get(id),
        today,
        bestsShown,
        bestsActivities,
      }) ?? []
  )
