import type { ForecastReason, LimiterJudgement } from '@repo/contracts'

import {
  clockFor,
  formatDay,
  formatDuration,
  formatPaceOfSpeed,
  formatPower,
  formatRaceTime,
} from '@/format/format'
import {
  type ReasonContext,
  type ReasonRow,
  reasonRows,
  reasonWords,
} from '@/forecast/describe'
import { dateOf } from '@/plan/days'

import type { ForecastState } from '@/forecast/rows'

/*
 * What to work on for a Goal Event, in words: its Strong Point and its
 * Limiter as the Training Engine judged them, each with its number, and
 * what would help. A code or numbers this build has no words for are
 * skipped, never guessed at.
 */

/** A Strong Point or a Limiter: what it is, then its number in one sentence with no full stop, so the Forecast's list can show the same words. */
export interface JudgedWords {
  readonly title: string
  readonly body: string
}

export type WorkOn =
  | {
      readonly kind: 'judged'
      readonly strongPoint: JudgedWords | undefined
      readonly limiter: (JudgedWords & { readonly help?: string }) | undefined
      /** The Limiter as the Athlete would ask the Coach about it, such as "my long run". */
      readonly asked: string | undefined
    }
  | { readonly kind: 'waiting'; readonly words: string }

const SPORTS = {
  running: { one: 'run', many: 'runs', threshold: 'threshold pace' },
  cycling: { one: 'ride', many: 'rides', threshold: 'threshold power' },
} as const

const sportOf = (params: ForecastReason['params']) =>
  SPORTS[params.sport === 'cycling' ? 'cycling' : 'running']

const num = (
  params: ForecastReason['params'] | undefined,
  key: string
): number | undefined => {
  const value = params?.[key]
  return typeof value === 'number' ? value : undefined
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

const PHASES: Partial<Record<string, string>> = {
  base: 'Base',
  build: 'Build',
  peak: 'Peak',
  taper: 'Taper',
  recovery: 'Recovery',
}

// A whole percent, or to a tenth where rounding would land on the 5% bar itself.
const percent = (share: number): string => {
  const whole = Math.round(share * 100)
  return whole === 5 && share !== 0.05
    ? `${(share * 100).toFixed(1)}%`
    : `${whole}%`
}

/** The longest session against what the Goal Event needs, in the Forecast's own words for it. */
const longSessionBody = (params: ForecastReason['params']) =>
  reasonWords({ code: 'long-session-short', params })

const thresholdBody = (params: ForecastReason['params']) => {
  const target = num(params, 'targetSeconds')
  if (target === undefined) return undefined
  const finish = `a ${formatRaceTime(target, clockFor([target]))} finish`
  if (params.sport === 'cycling') {
    const have = num(params, 'thresholdPower')
    const needed = num(params, 'neededPower')
    if (have === undefined || needed === undefined) return undefined
    if (formatPower(have) === formatPower(needed))
      return `Your threshold power, ${formatPower(have)}, is about what ${finish} needs`
    return `Your threshold power, ${formatPower(have)}, is ${have > needed ? 'above' : 'below'} the about ${formatPower(needed)} ${finish} needs`
  }
  const have = num(params, 'thresholdPace')
  const needed = num(params, 'neededPace')
  if (have === undefined || needed === undefined) return undefined
  if (formatPaceOfSpeed(have) === formatPaceOfSpeed(needed))
    return `Your threshold pace, ${formatPaceOfSpeed(have)}, is about what ${finish} needs`
  return `Your threshold pace, ${formatPaceOfSpeed(have)}, is ${have > needed ? 'faster' : 'slower'} than the about ${formatPaceOfSpeed(needed)} ${finish} needs`
}

const durabilityBody = (params: ForecastReason['params']) => {
  const sport = sportOf(params)
  const drift = num(params, 'drift')
  const sessions = num(params, 'sessions')
  if (drift === undefined || sessions === undefined) return undefined
  const which =
    sessions === 1
      ? `your last long ${sport.one}`
      : `your last ${sessions} long ${sport.many}`
  return drift <= 0
    ? `Your heart rate held steady over the second half of ${which}`
    : `Your heart rate drifted ${percent(drift)} over the second half of ${which}; under 5% is steady`
}

const consistencyBody = (params: ForecastReason['params']) => {
  const kept = num(params, 'kept')
  const judged = num(params, 'judged')
  const phase = PHASES[String(params.phase)]
  if (kept === undefined || judged === undefined || phase === undefined)
    return undefined
  if (judged === 1)
    return kept === 1
      ? `You kept the first week of ${phase}`
      : `You did not keep the first week of ${phase}`
  return `You kept ${kept} of the ${judged} weeks of ${phase} so far`
}

/** A Strong Point's or a Limiter's words, or undefined for one this build cannot word. */
export const judgedWords = (
  judged: ForecastReason,
  role: 'strong-point' | 'limiter'
): JudgedWords | undefined => {
  const sport = sportOf(judged.params)
  const [title, body] = (() => {
    switch (judged.code) {
      case 'long-session':
        return [`Your long ${sport.one}`, longSessionBody(judged.params)]
      case 'threshold':
        return [`Your ${sport.threshold}`, thresholdBody(judged.params)]
      case 'durability':
        return [
          role === 'strong-point' ? 'Your endurance holds' : 'Your endurance',
          durabilityBody(judged.params),
        ]
      case 'consistency':
        return ['Kept Weeks', consistencyBody(judged.params)]
      default:
        return [undefined, undefined]
    }
  })()
  return title === undefined || body === undefined ? undefined : { title, body }
}

/** The Limiter as the Athlete would name it to the Coach. */
const askedOf = (limiter: ForecastReason): string | undefined => {
  const sport = sportOf(limiter.params)
  switch (limiter.code) {
    case 'long-session':
      return `my long ${sport.one}`
    case 'threshold':
      return `my ${sport.threshold}`
    case 'durability':
      return 'my endurance'
    case 'consistency':
      return 'keeping my weeks'
    default:
      return undefined
  }
}

const on = (params: ForecastReason['params']) =>
  typeof params.on === 'string' ? formatDay(dateOf(params.on)) : undefined

/** What would help a Limiter, in a sentence, or undefined for advice this build cannot word. */
export const helpWords = (help: ForecastReason): string | undefined => {
  const { params } = help
  const sport = sportOf(params)
  const day = on(params)
  const minutes = num(params, 'minutes')
  const needed = num(params, 'neededMinutes')
  switch (help.code) {
    case 'plan-reaches':
      return minutes === undefined || day === undefined
        ? undefined
        : `Your plan reaches ${formatDuration(minutes * 60)} on ${day}, so the long ${sport.many} matter most.`
    case 'plan-longest':
      return minutes === undefined || day === undefined
        ? undefined
        : `Your plan’s longest ${sport.one} before it is ${formatDuration(minutes * 60)}, on ${day}, so each long ${sport.one} counts.`
    case 'build-long-session':
      return needed === undefined
        ? undefined
        : `Build your longest ${sport.one} towards ${formatDuration(needed * 60)}.`
    case 'next-hard-session':
      return day === undefined
        ? undefined
        : `The hard ${sport.many} in your plan raise it; the next is on ${day}.`
    case 'hard-sessions':
      return `The hard ${sport.many} in your plan raise it.`
    case 'next-long-session':
      return day === undefined
        ? undefined
        : `Keep your long ${sport.many} easy and steady; the next is on ${day}.`
    case 'steady-long-sessions':
      return `Keep your long ${sport.many} easy and steady.`
    case 'keep-weeks': {
      const weeks = num(params, 'weeks')
      const phase = PHASES[String(params.phase)]
      if (weeks === undefined) return undefined
      return weeks === 0 || phase === undefined
        ? 'Keeping your weeks from here would move this forecast most.'
        : `Keeping the next ${plural(weeks, 'week')} of ${phase} would move this forecast most.`
    }
    default:
      return undefined
  }
}

/** What judging waits for, and how far along it is, such as "Judged once 3 weeks of your plan are behind you and a long run has heart rate. 1 week so far." */
export const waitingWords = (params: ForecastReason['params']): string => {
  const sport = sportOf(params)
  const weeks = num(params, 'weeks') ?? 0
  const needed = num(params, 'weeksNeeded') ?? 3
  const missing = [
    ...(weeks < needed
      ? [`${plural(needed, 'week')} of your plan are behind you`]
      : []),
    ...(num(params, 'heartRate') === 0
      ? [`a long ${sport.one} has heart rate`]
      : []),
    ...(num(params, 'range') === 0 ? ['it has a forecast range'] : []),
  ]
  const once =
    missing.length === 0
      ? 'Judged once your next update is in.'
      : `Judged once ${missing.slice(0, -1).join(', ')}${missing.length > 1 ? ' and ' : ''}${missing.at(-1)}.`
  if (weeks >= needed) return once
  return `${once} ${weeks === 0 ? 'None' : plural(weeks, 'week')} so far.`
}

/** A Goal Event's Strong Point and Limiter in words, or what judging waits for; undefined with no judgement yet. */
export const workOnOf = (
  judgement: LimiterJudgement | null | undefined
): WorkOn | undefined => {
  if (judgement === null || judgement === undefined) return undefined
  if (judgement.kind === 'waiting')
    return { kind: 'waiting', words: waitingWords(judgement.params ?? {}) }
  if (judgement.kind !== 'judged') return undefined
  const strongPoint =
    judgement.strongPoint == null
      ? undefined
      : judgedWords(judgement.strongPoint, 'strong-point')
  const limited =
    judgement.limiter == null
      ? undefined
      : judgedWords(judgement.limiter, 'limiter')
  const help = judgement.help == null ? undefined : helpWords(judgement.help)
  return {
    kind: 'judged',
    strongPoint,
    limiter:
      limited === undefined
        ? undefined
        : help === undefined
          ? limited
          : { ...limited, help },
    asked:
      judgement.limiter == null || limited === undefined
        ? undefined
        : askedOf(judgement.limiter),
  }
}

/** The Forecast's Holding it back list with the Limiter first, in the same words as What to work on, so the two screens never disagree. */
export const limiterFirst = (
  gaps: readonly ForecastReason[],
  judgement: LimiterJudgement | null | undefined,
  context: ReasonContext = {}
): ReasonRow[] => {
  const work = workOnOf(judgement)
  const limiter = work?.kind === 'judged' ? work.limiter : undefined
  if (limiter === undefined) return reasonRows(gaps, context)
  // The longest session's gap says the same as the Limiter, so it shows once.
  return [
    { number: undefined, words: limiter.body },
    ...reasonRows(
      gaps.filter((gap) => reasonWords(gap, context) !== limiter.body),
      context
    ),
  ]
}

/** The question "Ask the Coach about this" starts a Conversation with. */
export const askAbout = (
  eventName: string,
  work: Extract<WorkOn, { kind: 'judged' }>
): string | undefined =>
  work.asked === undefined || work.limiter === undefined
    ? undefined
    : `Why is ${work.asked} what holds me back most for ${eventName}, and what would help? What to work on says: ${work.limiter.body}.`

/** The Goal Events not yet passed, soonest first. */
export const aheadInDateOrder = <E extends { readonly date: string }>(
  events: readonly E[],
  today: string
): E[] => {
  const ahead = events.filter(({ date }) => date >= today)
  // Hermes has no toSorted, so a copy is sorted in place.
  ahead.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return ahead
}

interface UpcomingGoalEvent {
  readonly id: string
  readonly name: string
  readonly date: string
}

/**
 * The What to work on row's line, for the soonest Goal Event ahead with a
 * judgement: its Limiter, that it is going well, or that it is not judged
 * yet; none without one.
 */
export const whatToWorkOnLine = (
  events: readonly UpcomingGoalEvent[],
  forecasts: ReadonlyMap<string, ForecastState>,
  today: string
): string | undefined => {
  const judged = aheadInDateOrder(events, today).flatMap((event) => {
    const forecast = forecasts.get(event.id)
    const work =
      typeof forecast === 'object' ? workOnOf(forecast.judgement) : undefined
    return work === undefined ? [] : [{ event, work }]
  })
  const [first] = judged
  if (first === undefined) return undefined
  const { event, work } = first
  if (work.kind === 'waiting') return `${event.name}: not judged yet`
  if (work.limiter !== undefined)
    return `${event.name}: ${work.limiter.title.charAt(0).toLowerCase()}${work.limiter.title.slice(1)}`
  return `${event.name}: going well`
}
