import type { ForecastReason, ForecastWeek, ResultRange } from '@repo/contracts'

import { formatDuration } from '@/format/format'

import type { ForecastRow } from './rows'

/*
 * A Forecast in words. It is always a range with how sure TrainWise is, and
 * never a promise: the words say "likely", never "you will".
 */

export type Sure = 'low' | 'medium' | 'high'

/** How sure, from the engine's word; one this build does not know counts as the least sure. */
export const sureOf = (confidence: string): Sure =>
  confidence === 'high' || confidence === 'medium' ? confidence : 'low'

export const SURE_WORDS: Record<Sure, string> = {
  low: 'Not sure yet',
  medium: 'Fairly sure',
  high: 'Quite sure',
}

const minutesOf = (seconds: number) => Math.round(seconds / 60)

/** "1:52" from an hour, "48 min" under it, to the nearest minute. */
export const formatResult = (seconds: number): string => {
  const minutes = minutesOf(seconds)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

/** "1:46 to 1:58", or "48 to 56 min" when both ends are under an hour. */
export const formatRange = (range: ResultRange): string => {
  const fastest = minutesOf(range.fastestSeconds)
  const slowest = minutesOf(range.slowestSeconds)
  if (slowest < 60) return `${fastest} to ${slowest} min`
  return `${formatResult(range.fastestSeconds)} to ${formatResult(range.slowestSeconds)}`
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

/** "1 hour 52 minutes", as VoiceOver should say a result. */
export const spokenResult = (seconds: number): string => {
  const minutes = minutesOf(seconds)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return plural(rest, 'minute')
  if (rest === 0) return plural(hours, 'hour')
  return `${plural(hours, 'hour')} ${plural(rest, 'minute')}`
}

export const likelyLine = (range: ResultRange): string =>
  `Most likely about ${formatResult(range.likelySeconds)}`

/** The range as one sentence for VoiceOver, never a single time on its own. */
export const spokenRange = (range: ResultRange): string =>
  `likely between ${spokenResult(range.fastestSeconds)} and ${spokenResult(range.slowestSeconds)}, most likely about ${spokenResult(range.likelySeconds)}`

type TargetForecast = ForecastRow['targets'][number]

const OUTLOOKS = {
  likely: 'Likely',
  possible: 'Possible',
  unlikely: 'Unlikely',
} as const

export type Outlook = keyof typeof OUTLOOKS

/** A Target's name and how likely it is, or undefined for an outlook this build has no words for. */
export const describeTarget = (
  forecast: TargetForecast
):
  | {
      readonly name: string
      readonly seconds: number | null
      readonly outlook: Outlook
      readonly words: string
    }
  | undefined => {
  if (!(forecast.outlook in OUTLOOKS)) return undefined
  const outlook = forecast.outlook as Outlook
  const seconds =
    forecast.target.kind === 'time' ? forecast.target.seconds : null
  const name =
    seconds === null
      ? 'Finish'
      : `${forecast.which === 'stretch' ? 'Stretch' : 'Target'} ${formatResult(seconds)}`
  return { name, seconds, outlook, words: OUTLOOKS[outlook] }
}

/** "Your 1:55 target is likely; your 1:50 stretch is possible.", for a card with no room for the rows. */
export const targetsLine = (targets: readonly TargetForecast[]): string => {
  const parts = targets.flatMap((each) => {
    const described = describeTarget(each)
    if (described === undefined) return []
    const what =
      described.seconds === null
        ? 'finishing'
        : `your ${formatResult(described.seconds)} ${each.which === 'stretch' ? 'stretch' : 'target'}`
    return [`${what} is ${described.words.toLowerCase()}`]
  })
  if (parts.length === 0) return ''
  const line = parts.join('; ')
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`
}

const SPORT_WORDS = {
  running: { one: 'run', many: 'runs', threshold: 'threshold pace' },
  cycling: { one: 'ride', many: 'rides', threshold: 'threshold power' },
} as const

const sportOf = (reason: ForecastReason) =>
  SPORT_WORDS[reason.params.sport === 'cycling' ? 'cycling' : 'running']

const num = (reason: ForecastReason, key: string): number | undefined => {
  const value = reason.params[key]
  return typeof value === 'number' ? value : undefined
}

const WINDOW = 'in the last 6 weeks'

/** A reason the engine gave, in words, or undefined for a code or numbers this build has no words for. */
export const reasonWords = (reason: ForecastReason): string | undefined => {
  const sport = sportOf(reason)
  const days = num(reason, 'days')
  switch (reason.code) {
    case 'recent-efforts':
      return days === undefined || days === 0
        ? undefined
        : `${plural(days, 'day')} of hard ${sport.many} ${WINDOW}`
    case 'threshold':
      return days === undefined
        ? `Your ${sport.threshold}`
        : `Your ${sport.threshold}, set ${plural(days, 'day')} ago`
    case 'fitness': {
      const today = num(reason, 'today')
      const onTheDay = num(reason, 'onTheDay')
      if (today === undefined || onTheDay === undefined) return undefined
      return Math.round(onTheDay) > Math.round(today)
        ? `Your fitness, ${Math.round(today)} now and about ${Math.round(onTheDay)} by the day if your plan goes as planned`
        : `Your fitness, ${Math.round(today)} now`
    }
    case 'plan-followed':
    case 'plan-followed-loosely': {
      const done = num(reason, 'done')
      const due = num(reason, 'due')
      if (done === undefined || due === undefined) return undefined
      return `You did ${done} of ${plural(due, 'planned workout')} in the last 4 weeks`
    }
    case 'weeks-to-go': {
      const weeks = num(reason, 'weeks')
      if (weeks === undefined) return undefined
      return `${plural(Math.round(weeks), 'week')} to go, so the range on the day allows for them`
    }
    case 'goal-event-passed':
      return 'This goal event has passed'
    case 'beyond-model':
      if (num(reason, 'mostMeters') !== undefined)
        return 'TrainWise cannot forecast a run longer than a marathon yet'
      if (num(reason, 'leastMeters') !== undefined)
        return 'TrainWise forecasts runs from 1.5 km to about 4 hours best, so it is less sure of this one'
      return 'TrainWise cannot forecast a ride longer than 6 hours yet'
    case 'no-recent-efforts':
      return `No hard ${sport.many} ${WINDOW}`
    case 'few-recent-efforts':
      return days === undefined
        ? undefined
        : `Only ${plural(days, 'day')} of hard ${sport.many} ${WINDOW}`
    case 'no-power': {
      const rides = num(reason, 'rides')
      if (rides === undefined) return undefined
      return rides === 1
        ? `1 of your rides ${WINDOW} had no power`
        : `${rides} of your rides ${WINDOW} had no power`
    }
    case 'no-threshold':
      return `No ${sport.threshold} yet`
    case 'threshold-old':
      return days === undefined
        ? undefined
        : `Your ${sport.threshold} was set ${plural(days, 'day')} ago`
    case 'threshold-age-unknown':
      return `TrainWise does not know when your ${sport.threshold} was set`
    case 'short-history': {
      if (days === undefined) return undefined
      return `Only ${plural(Math.floor(days / 7), 'week')} of training history, so it counts on no gain from your plan yet`
    }
    case 'long-session-short': {
      const longest = num(reason, 'longestMinutes')
      const needed = num(reason, 'neededMinutes')
      if (longest === undefined || needed === undefined) return undefined
      return longest === 0
        ? `No long ${sport.one} ${WINDOW}; the distance needs about ${formatDuration(needed * 60)}`
        : `Your longest ${sport.one} ${WINDOW} was ${formatDuration(longest * 60)}; the distance needs about ${formatDuration(needed * 60)}`
    }
    case 'course-unknown':
      return 'TrainWise does not know the course, so climbs could make it slower'
    case 'show-effort':
      return sport.one === 'ride'
        ? 'Ride hard for 20 minutes or more, with power'
        : 'Race a 5 or 10 km, or run hard for 20 minutes or more'
    case 'ride-with-power':
      return 'Ride with power, from a power meter or a smart trainer'
    case 'set-threshold':
      return `Set your ${sport.threshold}`
    case 'refresh-threshold':
      return sport.one === 'ride'
        ? 'Ride a 20 minute test to refresh your threshold power'
        : 'Run a 30 minute time trial to refresh your threshold pace'
    case 'build-long-session': {
      const needed = num(reason, 'neededMinutes')
      return needed === undefined
        ? undefined
        : `Build your longest ${sport.one} towards ${formatDuration(needed * 60)}`
    }
    case 'follow-plan':
      return 'Follow your plan more closely: it is what moves the range on the day'
    default:
      return undefined
  }
}

/** Each reason in words, skipping any this build cannot word. */
export const reasonsInWords = (reasons: readonly ForecastReason[]): string[] =>
  reasons.flatMap((reason) => {
    const words = reasonWords(reason)
    return words === undefined ? [] : [words]
  })

const MINUTE_STEPS = [1, 2, 5, 10, 15, 30, 60, 120]

/** A time axis with round ticks a whole number of minutes apart, at most `most` gaps, holding every value. */
export const timeAxis = (
  values: readonly number[],
  most = 4
): { readonly lo: number; readonly hi: number; readonly ticks: number[] } => {
  const min = Math.min(...values)
  const max = Math.max(...values)
  for (const minutes of MINUTE_STEPS) {
    const step = minutes * 60
    const lo = Math.floor(min / step) * step
    const hi = Math.max(Math.ceil(max / step) * step, lo + step)
    if ((hi - lo) / step <= most)
      return {
        lo,
        hi,
        ticks: Array.from(
          { length: Math.round((hi - lo) / step) + 1 },
          (_, index) => lo + index * step
        ),
      }
  }
  return { lo: min, hi: max, ticks: [min, max] }
}

/** A tick's words: the minutes alone under an hour, so "45", "50", "55", "1:00" read as one scale. */
export const tickLabel = (seconds: number, hi: number): string =>
  hi <= 3600 ? `${minutesOf(seconds)}` : formatResult(seconds)

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const weekOf = (iso: string) => {
  const [, month, day] = iso.split('-').map(Number)
  return `Week of ${day} ${SHORT_MONTHS[(month ?? 1) - 1]}`
}

/** The weeks with a range on the day, oldest first, which the history chart draws. */
export const historyWeeks = (
  history: readonly ForecastWeek[]
): (ForecastWeek & { readonly onTheDay: ResultRange })[] =>
  history.flatMap((week) =>
    week.onTheDay === null ? [] : [{ ...week, onTheDay: week.onTheDay }]
  )

// Read from the end rather than reversed, as Hermes has no toReversed.
const newestFirst = <T>(items: readonly T[]): T[] =>
  items.flatMap((_, index) => {
    const item = items[items.length - 1 - index]
    return item === undefined ? [] : [item]
  })

/** Every week of the history as a table row, newest first. */
export const historyRows = (history: readonly ForecastWeek[]) =>
  newestFirst(historyWeeks(history)).map((week) => ({
    label: weekOf(week.weekOf),
    values: [
      formatRange(week.onTheDay),
      formatResult(week.onTheDay.likelySeconds),
      SURE_WORDS[sureOf(week.confidence)],
    ],
  }))

/** How the likely time on the day moved over the history, in a sentence, or undefined with under two weeks of it. */
export const historySummary = (
  history: readonly ForecastWeek[]
): string | undefined => {
  const weeks = historyWeeks(history)
  const first = weeks[0]
  const last = weeks.at(-1)
  if (first === undefined || last === undefined || weeks.length < 2)
    return undefined
  const span = plural(weeks.length, 'week')
  const change =
    minutesOf(last.onTheDay.likelySeconds) -
    minutesOf(first.onTheDay.likelySeconds)
  if (change === 0)
    return `Your likely time on the day held steady over ${span}.`
  return `Your likely time on the day ${change < 0 ? 'came down' : 'went up'} ${plural(Math.abs(change), 'minute')} over ${span}.`
}

/** Everything the Forecast screen and its card show, worked out from the row. */
export const describeForecast = (forecast: ForecastRow) => {
  const sure = sureOf(forecast.confidence)
  const targets = forecast.targets.flatMap((each) => {
    const described = describeTarget(each)
    return described === undefined ? [] : [described]
  })
  const reasons = {
    helps: reasonsInWords(forecast.improvements),
    gaps: reasonsInWords(forecast.gaps),
    rests: reasonsInWords(forecast.factors),
  }
  const onTheDay = forecast.onTheDay
  if (onTheDay === null) return { sure, targets, reasons, range: undefined }
  const rows = [
    ...(forecast.today === null
      ? []
      : [{ label: 'Today', ...forecast.today, strong: false }]),
    { label: 'On the day', ...onTheDay, strong: true },
  ]
  const marks = targets.flatMap(({ name, seconds }) =>
    seconds === null ? [] : [{ label: name, seconds }]
  )
  const axis = timeAxis([
    ...rows.flatMap((row) => [row.fastestSeconds, row.slowestSeconds]),
    ...marks.map((mark) => mark.seconds),
  ])
  const spoken = [
    ...rows.map((row) => `${row.label}, ${spokenRange(row)}.`),
    ...targets.map(
      (target) =>
        `${target.seconds === null ? 'Finishing' : `${target.name.split(' ')[0]} ${spokenResult(target.seconds)}`}: ${target.words.toLowerCase()}.`
    ),
  ].join(' ')
  return {
    sure,
    targets,
    reasons,
    range: {
      words: formatRange(onTheDay),
      likely: likelyLine(onTheDay),
      rows,
      marks,
      lo: axis.lo,
      hi: axis.hi,
      ticks: axis.ticks.map((seconds) => ({
        seconds,
        label: tickLabel(seconds, axis.hi),
      })),
      label: spoken,
    },
  }
}

/** What a Goal Event's row says of its Forecast: the range on the day and how sure, or that there is none yet. */
export const rowLine = (
  forecast: ForecastRow | undefined
): { readonly value: string; readonly sure: string | undefined } => {
  if (forecast === undefined)
    return { value: 'No forecast yet', sure: undefined }
  const sure = SURE_WORDS[sureOf(forecast.confidence)]
  return forecast.onTheDay === null
    ? { value: 'No range yet', sure }
    : { value: formatRange(forecast.onTheDay), sure }
}
