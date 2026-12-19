import type { ForecastReason, ForecastWeek, ResultRange } from '@repo/contracts'

import {
  type Clock,
  clockFor,
  formatCount,
  formatDistance,
  formatDuration,
  formatRaceClock,
  formatRaceRange,
  formatRaceTime,
  keepTogether,
} from '@/format/format'

import type { ForecastRow, ForecastState } from './rows'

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
  high: 'Sure',
}

export { type Clock, clockFor }

/** "1 h 52", "48 min" or "19:45 min", in the Forecast's clock. */
export const formatTime = formatRaceTime

/** "1 h 46 to 1 h 58", "48 to 56 min" or "19:30 to 20:45 min": the fast end rounded down and the slow end up, so the ends never meet. */
export const formatRange = (
  range: ResultRange,
  clock: Clock = clockFor([range.fastestSeconds, range.slowestSeconds])
): string => formatRaceRange(range.fastestSeconds, range.slowestSeconds, clock)

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

/** "1 hour 52 minutes", or "19 minutes 45 seconds" for a short event, as VoiceOver should say a time. */
export const spokenTime = (
  seconds: number,
  clock: Clock,
  round: (n: number) => number = Math.round
): string => {
  if (clock.seconds) {
    const whole = round(seconds)
    const rest = whole % 60
    const minutes = Math.floor(whole / 60)
    if (minutes === 0) return plural(rest, 'second')
    const said = plural(minutes, 'minute')
    return rest === 0 ? said : `${said} ${plural(rest, 'second')}`
  }
  const minutes = round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return plural(rest, 'minute')
  if (rest === 0) return plural(hours, 'hour')
  return `${plural(hours, 'hour')} ${plural(rest, 'minute')}`
}

export const likelyLine = (range: ResultRange, clock: Clock): string =>
  `Most likely about ${formatTime(range.likelySeconds, clock)}`

/** The range as one sentence for VoiceOver, never a single time on its own. */
export const spokenRange = (
  range: ResultRange,
  clock: Clock = clockFor([range.fastestSeconds, range.slowestSeconds])
): string =>
  `likely between ${spokenTime(range.fastestSeconds, clock, Math.floor)} and ${spokenTime(range.slowestSeconds, clock, Math.ceil)}, most likely about ${spokenTime(range.likelySeconds, clock)}`

type TargetForecast = ForecastRow['targets'][number]

const OUTLOOKS = {
  likely: 'Likely',
  possible: 'Possible',
  unlikely: 'Unlikely',
} as const

export type Outlook = keyof typeof OUTLOOKS

/** A Target's name and how likely it is, or undefined for an outlook this build has no words for. */
export const describeTarget = (
  forecast: TargetForecast,
  clock: Clock
):
  | {
      readonly name: string
      /** The name as VoiceOver should say it. */
      readonly spoken: string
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
      : `${forecast.which === 'stretch' ? 'Stretch' : 'Target'} ${formatTime(seconds, clock)}`
  const spoken =
    seconds === null
      ? 'Finishing'
      : `${forecast.which === 'stretch' ? 'Stretch' : 'Target'} ${spokenTime(seconds, clock)}`
  return { name, spoken, seconds, outlook, words: OUTLOOKS[outlook] }
}

/** "Your 1 h 55 target is likely; your 1 h 50 stretch is possible.", for a card with no room for the rows. */
export const targetsLine = (
  targets: readonly TargetForecast[],
  clock: Clock
): string => {
  const parts = targets.flatMap((each) => {
    const described = describeTarget(each, clock)
    if (described === undefined) return []
    const what =
      described.seconds === null
        ? 'finishing'
        : `your ${formatTime(described.seconds, clock)} ${each.which === 'stretch' ? 'stretch' : 'target'}`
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

/** What a Forecast's words know beyond the Forecast itself. */
export interface ReasonContext {
  /** The Sports whose Threshold Intervals.icu once held, so one missing now was cleared there rather than never set. */
  readonly heldBefore?: ReadonlySet<string>
}

// The measure a Sport's Forecast rests on, as the Threshold history names it.
const FORECAST_MEASURE = { running: 'pace', cycling: 'power' } as const

/** The Sports whose Forecast measure the Threshold history holds a value for. */
export const thresholdsHeldBefore = (
  history: readonly { readonly sport: string; readonly measure: string }[]
): ReadonlySet<string> =>
  new Set(
    history.flatMap(({ sport, measure }) =>
      (sport === 'running' || sport === 'cycling') &&
      FORECAST_MEASURE[sport] === measure
        ? [sport]
        : []
    )
  )

const num = (reason: ForecastReason, key: string): number | undefined => {
  const value = reason.params[key]
  return typeof value === 'number' ? value : undefined
}

const COURSE_WORDS: Partial<Record<string, string>> = {
  flat: 'flat',
  rolling: 'rolling',
  hilly: 'hilly',
  mountainous: 'mountainous',
}

const WINDOW = 'in the last 6 weeks'

/** A reason the engine gave, in words, or undefined for a code or numbers this build has no words for. */
export const reasonWords = (
  reason: ForecastReason,
  { heldBefore }: ReasonContext = {}
): string | undefined => {
  const sport = sportOf(reason)
  const days = num(reason, 'days')
  const cleared = heldBefore?.has(String(reason.params.sport)) ?? false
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
        ? `Your fitness, ${Math.round(today)} now and about ${Math.round(onTheDay)} by the day if you follow your plan`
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
      return weeks < 1
        ? `${plural(Math.max(1, Math.round(weeks * 7)), 'day')} to go, so the range on the day is wider`
        : `${plural(Math.round(weeks), 'week')} to go, so the range on the day is wider`
    }
    case 'goal-event-passed':
      return 'This goal event has passed'
    case 'beyond-model':
      if (num(reason, 'mostMeters') !== undefined)
        return 'TrainWise cannot forecast a run longer than a marathon yet'
      if (num(reason, 'leastMeters') !== undefined)
        return 'TrainWise is most reliable for runs of 1.5 km up to about 4 hours, so it is less sure of this one'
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
      return cleared
        ? `Intervals.icu no longer has your ${sport.threshold}`
        : `No ${sport.threshold} yet`
    case 'threshold-old':
      return days === undefined
        ? undefined
        : `Your ${sport.threshold} was set ${plural(days, 'day')} ago`
    case 'threshold-age-unknown':
      return `TrainWise does not know when your ${sport.threshold} was set`
    case 'short-history': {
      if (days === undefined) return undefined
      const span =
        days < 14 ? plural(days, 'day') : plural(Math.floor(days / 7), 'week')
      return `Only ${span} of training history, so it assumes no gain from training yet`
    }
    case 'long-session-short': {
      const longest = num(reason, 'longestMinutes')
      const needed = num(reason, 'neededMinutes')
      if (longest === undefined || needed === undefined) return undefined
      return longest === 0
        ? `No long ${sport.one} ${WINDOW}; the distance needs about ${formatDuration(needed * 60)}`
        : `Your longest ${sport.one} ${WINDOW} was ${formatDuration(longest * 60)}; the distance needs about ${formatDuration(needed * 60)}`
    }
    case 'course': {
      const meters = num(reason, 'meters')
      const climbing = num(reason, 'climbingMeters')
      const type = COURSE_WORDS[String(reason.params.courseType)]
      const least = num(reason, 'leastMeters')
      const most = num(reason, 'mostMeters')
      if (meters === undefined) return undefined
      if (type !== undefined && least !== undefined && most !== undefined)
        return `Your course: ${formatDistance(meters)}, ${type}, so ${formatCount(least)} to ${formatCount(most)} m of climbing`
      if (climbing === undefined) return undefined
      return climbing === 0
        ? `Your course: ${formatDistance(meters)}, flat`
        : `Your course: ${formatDistance(meters)} with ${formatCount(climbing)} m of climbing`
    }
    case 'weight': {
      const kilograms = num(reason, 'kilograms')
      return kilograms === undefined
        ? undefined
        : `Your weight, ${kilograms} kg, from Intervals.icu`
    }
    case 'races': {
      const races = num(reason, 'races')
      const faster = num(reason, 'faster')
      if (races === undefined || faster === undefined) return undefined
      const percent = Math.round(Math.abs(faster) * 100)
      const raced = `${races === 1 ? 'Your race' : `Your ${races} races`} in the last 36 weeks`
      return percent === 0
        ? `${raced}, which went as your training said`
        : `${raced}, about ${percent}% ${faster > 0 ? 'faster' : 'slower'} than your training said`
    }
    case 'course-unknown':
      return 'TrainWise does not know the course, so climbs could make it slower'
    case 'course-type-only': {
      const type = COURSE_WORDS[String(reason.params.courseType)]
      return type === undefined
        ? undefined
        : `Only that the course is ${type}, so the range allows for all the climbing that could mean`
    }
    case 'weight-unknown':
      return 'TrainWise does not know your weight, so it takes a typical rider up the climbs'
    case 'gives-way': {
      const taper = num(reason, 'taperWeeks')
      const wanted = num(reason, 'wanted')
      const slower = Math.round((num(reason, 'slowerBy') ?? 0) * 100)
      if (taper === undefined || wanted === undefined) return undefined
      const cost = slower > 0 ? `, so about ${slower}% slower` : ''
      return taper === 0
        ? `No taper of its own, to fit around your other goal event close by${cost}`
        : `A ${taper}-week taper rather than ${plural(wanted, 'week')}, to fit around your other goal event close by${cost}`
    }
    case 'show-effort':
      return sport.one === 'ride'
        ? 'Ride hard for 20 minutes or more, with power'
        : 'Race a 5 or 10 km, or run hard for 20 minutes or more'
    case 'ride-with-power':
      return 'Ride with power, from a power meter or a smart trainer'
    case 'set-threshold':
      return cleared
        ? `Set your ${sport.threshold} in Intervals.icu again`
        : `Set your ${sport.threshold}`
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
    case 'add-course':
      return 'Add how hilly the course is to this goal event'
    case 'add-climbing':
      return 'Add the exact total climbing to this goal event'
    case 'set-weight':
      return 'Add your weight in Intervals.icu'
    default:
      return undefined
  }
}

/** Each reason in words, skipping any this build cannot word. */
export const reasonsInWords = (
  reasons: readonly ForecastReason[],
  context: ReasonContext = {}
): string[] =>
  reasons.flatMap((reason) => {
    const words = reasonWords(reason, context)
    return words === undefined ? [] : [words]
  })

/** A reason as a row: its number first, where it turns on one, then the rest of its words, with a bar where the number is a share. */
export interface ReasonRow {
  readonly number: string | undefined
  readonly words: string
  readonly bar?:
    | { readonly kind: 'share'; readonly share: number }
    | { readonly kind: 'count'; readonly done: number; readonly of: number }
}

/** A reason as a row that leads with its number, or its whole sentence for one with none; undefined as `reasonWords` is. */
export const reasonRow = (
  reason: ForecastReason,
  context: ReasonContext = {}
): ReasonRow | undefined => {
  const words = reasonWords(reason, context)
  if (words === undefined) return undefined
  const sport = sportOf(reason)
  const days = num(reason, 'days') ?? 0
  const hard = (n: number) => ({
    number: plural(n, 'day'),
    words: `of hard ${sport.many} ${WINDOW}`,
  })
  const set = {
    number: plural(days, 'day'),
    words: `since your ${sport.threshold} was set`,
  }
  switch (reason.code) {
    case 'recent-efforts':
    case 'few-recent-efforts':
      return hard(days)
    case 'threshold':
      return num(reason, 'days') === undefined
        ? { number: undefined, words }
        : set
    case 'threshold-old':
      return set
    case 'fitness': {
      const today = Math.round(num(reason, 'today') ?? 0)
      const onTheDay = Math.round(num(reason, 'onTheDay') ?? 0)
      return onTheDay > today
        ? {
            number: `${today} → ${onTheDay}`,
            words: 'your fitness now, and by the day if you follow your plan',
          }
        : { number: String(today), words: 'your fitness now' }
    }
    case 'plan-followed':
    case 'plan-followed-loosely': {
      const done = num(reason, 'done') ?? 0
      const due = num(reason, 'due') ?? 0
      return {
        number: `${done} of ${due}`,
        words: `planned ${due === 1 ? 'workout' : 'workouts'} done in the last 4 weeks`,
        bar: { kind: 'count', done, of: due },
      }
    }
    case 'weeks-to-go': {
      const weeks = num(reason, 'weeks') ?? 0
      return {
        number:
          weeks < 1
            ? plural(Math.max(1, Math.round(weeks * 7)), 'day')
            : plural(Math.round(weeks), 'week'),
        words: 'to go, so the range on the day is wider',
      }
    }
    case 'no-power':
      return {
        number: String(num(reason, 'rides') ?? 0),
        words: `of your rides ${WINDOW} had no power`,
      }
    case 'short-history':
      return {
        number:
          days < 14
            ? plural(days, 'day')
            : plural(Math.floor(days / 7), 'week'),
        words: 'of training history, so it assumes no gain from training yet',
      }
    case 'long-session-short': {
      const longest = num(reason, 'longestMinutes') ?? 0
      const needed = num(reason, 'neededMinutes') ?? 0
      if (longest === 0 || needed === 0) return { number: undefined, words }
      return {
        number: formatDuration(longest * 60),
        words: `your longest ${sport.one} ${WINDOW}, of the ${keepTogether(formatDuration(needed * 60))} the distance needs`,
        bar: { kind: 'share', share: Math.min(longest / needed, 1) },
      }
    }
    case 'weight':
      return {
        number: `${num(reason, 'kilograms')} kg`,
        words: 'your weight, from Intervals.icu',
      }
    default:
      return { number: undefined, words }
  }
}

/** Each reason as a row, skipping any this build cannot word. */
export const reasonRows = (
  reasons: readonly ForecastReason[],
  context: ReasonContext = {}
): ReasonRow[] =>
  reasons.flatMap((reason) => {
    const row = reasonRow(reason, context)
    return row === undefined ? [] : [row]
  })

const STEPS = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200]

export interface Axis {
  readonly lo: number
  readonly hi: number
  /** Round times from `lo` to `hi`, each written the same way. */
  readonly ticks: readonly {
    readonly seconds: number
    readonly label: string
  }[]
  /** What the ticks count in, such as "Minutes". */
  readonly unit: string
}

const tickLabel = (seconds: number, clock: Clock, step: number): string =>
  step < 60
    ? formatRaceClock(seconds, { hours: false, seconds: true })
    : formatRaceClock(seconds, { hours: clock.hours, seconds: false })

/** A time axis fitted to `values`, with round ticks at most `most` gaps apart, all in one format with its unit. */
export const timeAxis = (
  values: readonly number[],
  clock: Clock,
  most = 4
): Axis => {
  const min = Math.min(...values)
  const max = Math.max(...values)
  for (const step of STEPS) {
    if (step < 60 && !clock.seconds) continue
    const lo = Math.floor(min / step) * step
    const hi = Math.max(Math.ceil(max / step) * step, lo + step)
    if ((hi - lo) / step <= most)
      return {
        lo,
        hi,
        ticks: Array.from(
          { length: Math.round((hi - lo) / step) + 1 },
          (_, index) => {
            const seconds = lo + index * step
            return { seconds, label: tickLabel(seconds, clock, step) }
          }
        ),
        unit:
          step < 60
            ? 'Minutes and seconds'
            : clock.hours
              ? 'Hours and minutes'
              : 'Minutes',
      }
  }
  return { lo: min, hi: max, ticks: [], unit: '' }
}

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

/** "7 Dec" from a YYYY-MM-DD day. */
export const shortDate = (iso: string): string => {
  const [, month, day] = iso.split('-').map(Number)
  return `${day} ${SHORT_MONTHS[(month ?? 1) - 1]}`
}

/** Whole days from one YYYY-MM-DD day to another. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** The weeks with a range on the day, oldest first, which the history chart draws. */
export const historyWeeks = (
  history: readonly ForecastWeek[]
): (ForecastWeek & { readonly onTheDay: ResultRange })[] =>
  history.flatMap((week) =>
    week.onTheDay === null ? [] : [{ ...week, onTheDay: week.onTheDay }]
  )

const clockOfWeeks = (weeks: readonly { readonly onTheDay: ResultRange }[]) =>
  clockFor(
    weeks.flatMap(({ onTheDay }) => [
      onTheDay.fastestSeconds,
      onTheDay.slowestSeconds,
    ])
  )

// Read from the end rather than reversed, as Hermes has no toReversed.
const newestFirst = <T>(items: readonly T[]): T[] =>
  items.flatMap((_, index) => {
    const item = items[items.length - 1 - index]
    return item === undefined ? [] : [item]
  })

/** Every week of the history as a table row, newest first, in one clock. */
export const historyRows = (history: readonly ForecastWeek[]) => {
  const weeks = historyWeeks(history)
  const clock = clockOfWeeks(weeks)
  return newestFirst(weeks).map((week) => ({
    label: `Week of ${shortDate(week.weekOf)}`,
    values: [
      formatRange(week.onTheDay, clock),
      formatTime(week.onTheDay.likelySeconds, clock),
      SURE_WORDS[sureOf(week.confidence)],
    ],
  }))
}

/** The history chart's drawing: each week placed by its date, so a missing week leaves a gap, one axis and the words at each end. */
export const historyChart = (
  history: readonly ForecastWeek[],
  today: string
) => {
  const weeks = historyWeeks(history)
  const first = weeks[0]
  const last = weeks.at(-1)
  if (first === undefined || last === undefined) return undefined
  const clock = clockOfWeeks(weeks)
  const span = Math.max(daysBetween(first.weekOf, last.weekOf), 1)
  const since = daysBetween(last.weekOf, today)
  return {
    points: weeks.map((week) => ({
      at: daysBetween(first.weekOf, week.weekOf) / span,
      ...week.onTheDay,
    })),
    axis: timeAxis(
      weeks.flatMap(({ onTheDay }) => [
        onTheDay.fastestSeconds,
        onTheDay.slowestSeconds,
      ]),
      clock
    ),
    from: shortDate(first.weekOf),
    to: since >= 0 && since < 7 ? 'This week' : shortDate(last.weekOf),
  }
}

/** How the likely time on the day moved over the history, in a sentence, or undefined with under two weeks of it. */
export const historySummary = (
  history: readonly ForecastWeek[]
): string | undefined => {
  const weeks = historyWeeks(history)
  const first = weeks[0]
  const last = weeks.at(-1)
  if (first === undefined || last === undefined || weeks.length < 2)
    return undefined
  const clock = clockOfWeeks(weeks)
  const span = plural(
    Math.max(1, Math.round(daysBetween(first.weekOf, last.weekOf) / 7)),
    'week'
  )
  const change = last.onTheDay.likelySeconds - first.onTheDay.likelySeconds
  const moved = clock.seconds
    ? Math.round(Math.abs(change))
    : Math.round(Math.abs(change) / 60) * 60
  if (moved === 0)
    return `Your likely time on the day held steady over ${span}.`
  return `Your likely time on the day ${change < 0 ? 'came down' : 'went up'} ${spokenTime(moved, clock)} over ${span}.`
}

/**
 * Everything the Forecast screen and its card show, worked out from the row.
 * Under pain in a Race Week the stretch Target is left out, so nothing nudges
 * the Athlete towards a faster time.
 */
export const describeForecast = (
  forecast: ForecastRow,
  {
    today,
    underPain = false,
    heldBefore,
  }: {
    readonly today: string
    readonly underPain?: boolean
  } & ReasonContext
) => {
  const sure = sureOf(forecast.confidence)
  const kept = underPain
    ? forecast.targets.filter(({ which }) => which !== 'stretch')
    : forecast.targets
  const onTheDay = forecast.onTheDay
  const times = [
    ...[onTheDay, forecast.today].flatMap((range) =>
      range === null ? [] : [range.fastestSeconds, range.slowestSeconds]
    ),
    ...kept.flatMap(({ target }) =>
      target.kind === 'time' ? [target.seconds] : []
    ),
  ]
  const clock =
    times.length === 0 ? { hours: false, seconds: false } : clockFor(times)
  const targets = kept.flatMap((each) => {
    const described = describeTarget(each, clock)
    return described === undefined ? [] : [described]
  })
  const reasons = {
    helps: reasonRows(forecast.improvements, { heldBefore }),
    gaps: reasonRows(forecast.gaps, { heldBefore }),
    rests: reasonRows(forecast.factors, { heldBefore }),
  }
  // A day behind can be the server's time zone, not an old Forecast.
  const stale = daysBetween(forecast.day, today) > 1
  const shared = {
    sure,
    targets,
    line: targetsLine(kept, clock),
    reasons,
    stale,
  }
  if (onTheDay === null)
    return {
      ...shared,
      range: undefined,
      // More training data cannot bring a range back to these.
      outOfReach: forecast.gaps.some(
        ({ code }) => code === 'beyond-model' || code === 'goal-event-passed'
      ),
    }
  const rows = [
    ...(forecast.today === null
      ? []
      : [
          {
            label: stale ? shortDate(forecast.day) : 'Today',
            words: formatRange(forecast.today, clock),
            ...forecast.today,
            strong: false,
          },
        ]),
    {
      label: 'On the day',
      words: formatRange(onTheDay, clock),
      ...onTheDay,
      strong: true,
    },
  ]
  const marks = targets.flatMap(({ name, seconds }) =>
    seconds === null ? [] : [{ label: name, seconds }]
  )
  const axis = timeAxis(
    rows.flatMap((row) => [row.fastestSeconds, row.slowestSeconds]),
    clock
  )
  const spoken = `On the day, ${spokenRange(onTheDay, clock)}`
  return {
    ...shared,
    range: {
      words: formatRange(onTheDay, clock),
      likely: likelyLine(onTheDay, clock),
      spoken,
      rows,
      marks,
      axis,
      label: [
        ...rows.map((row) => `${row.label}, ${spokenRange(row, clock)}.`),
        ...targets.map(
          (target) => `${target.spoken}: ${target.words.toLowerCase()}.`
        ),
      ].join(' '),
    },
  }
}

/** What a Goal Event's row says of its Forecast: the range on the day and how sure, or why there is none. */
export const rowLine = (
  forecast: ForecastState
): {
  readonly value: string
  /** Whether `value` is a range, the row's number, rather than words about why there is none. */
  readonly ranged: boolean
  readonly sure: Sure | undefined
  readonly spoken: string
} => {
  if (forecast === undefined)
    return {
      value: 'No forecast yet',
      ranged: false,
      sure: undefined,
      spoken: 'No forecast yet',
    }
  if (forecast === 'changed')
    return {
      value: 'Being worked out again',
      ranged: false,
      sure: undefined,
      spoken: 'Forecast being worked out again after your change',
    }
  const sure = sureOf(forecast.confidence)
  if (forecast.onTheDay === null) {
    // The Forecast screen's own words, so the row never says data could help when nothing can.
    const beyond = forecast.gaps.find(({ code }) => code === 'beyond-model')
    const why = beyond === undefined ? undefined : reasonWords(beyond)
    return why === undefined
      ? { value: 'No range yet', ranged: false, sure, spoken: 'No range yet' }
      : { value: why, ranged: false, sure: undefined, spoken: why }
  }
  return {
    value: formatRange(forecast.onTheDay),
    ranged: true,
    sure,
    spoken: `On the day, ${spokenRange(forecast.onTheDay)}`,
  }
}
