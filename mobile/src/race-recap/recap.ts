import {
  type Clock,
  clockFor,
  formatDistance,
  formatDuration,
  formatRaceRange,
  formatRaceTime,
  formatRecentDay,
  keepTogether,
} from '@/format/format'
import type { ForecastRow } from '@/forecast/rows'
import type { GoalEventRow } from '@/goal-events/rows'
import type { InsightRow } from '@/insights/rows'
import { addDays, dateOf, daysBetween } from '@/plan/days'
import type { ProposalRow } from '@/plan/proposals'
import { longDayOf } from '@/plan/workout-reasons'

import type { RaceInputs, RaceRow } from './rows'

/** How the result sat against the Forecast it was raced against, as the race recap judged it. */
export type AgainstForecast = 'faster' | 'within' | 'slower'

/** A time on the result's axis, from 0 at its fast end to 1 at its slow end, with its words. */
export interface BarTick {
  readonly at: number
  /** "1 h 45". */
  readonly time: string
  /** "Target" or "Stretch". */
  readonly role: string
}

/** The result against the Forecast and the Targets, on one axis, faster to the left. */
export interface RaceBar {
  readonly result: number
  /** The Forecast's range on the day, from its fast end to its slow end. */
  readonly band:
    | { readonly from: number; readonly to: number; readonly words: string }
    | undefined
  readonly ticks: readonly BarTick[]
  /** All of it in words, for VoiceOver. */
  readonly label: string
}

/** The recovery Proposal offered for the race, as its card says it. */
export interface RecoveryView {
  readonly proposalId: string
  /** Waiting for an answer, or approved on this phone and not yet in the plan the phone holds. */
  readonly waiting: boolean
  /** "9 easy days, then back to your plan". */
  readonly title: string
  /** "Sized to your race of 1 h 43. No running until Thursday 17 December, and nothing hard until Wednesday 23 December." */
  readonly body: string
}

/** A race recap in words, from the race and what the phone holds around it. */
export interface RaceRecapView {
  readonly goalEventId: string
  /** "City Half Marathon · 21.1 km · Sunday". */
  readonly heading: string
  /** "1:43:12", to the second. */
  readonly time: string
  readonly verdict: string
  readonly bar: RaceBar
  /** What the Forecast takes from the race, or undefined when the phone cannot tell. */
  readonly learned: string | undefined
  readonly recovery: RecoveryView | undefined
  /** The Insight asking what is next, while it waits, by its ID. */
  readonly next: string | undefined
}

/** "1:43:12", or "48:32" under an hour: a race result to the second, as a watch shows it. */
const pad = (n: number) => String(n).padStart(2, '0')

export const formatResult = (seconds: number): string => {
  const whole = Math.round(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  return hours === 0
    ? `${minutes}:${pad(whole % 60)}`
    : `${hours}:${pad(minutes)}:${pad(whole % 60)}`
}

/** Where the result sat against the range on the day, as the engine's race recap judges it. */
export const againstForecast = (
  race: Pick<RaceRow, 'resultSeconds' | 'forecast'>
): AgainstForecast | undefined => {
  const { forecast, resultSeconds } = race
  if (forecast === null) return undefined
  if (resultSeconds < forecast.fastestSeconds) return 'faster'
  if (resultSeconds > forecast.slowestSeconds) return 'slower'
  return 'within'
}

interface Targets {
  readonly minimum: number | null
  readonly stretch: number | null
}

const targetsOf = (event: GoalEventRow): Targets => ({
  minimum: event.minimumTargetSeconds,
  stretch: event.stretchTargetSeconds,
})

const clockOf = (race: RaceRow, targets: Targets): Clock =>
  clockFor(
    [
      race.resultSeconds,
      race.forecast?.fastestSeconds,
      race.forecast?.slowestSeconds,
      targets.minimum,
      targets.stretch,
    ].filter((n): n is number => typeof n === 'number')
  )

// Under or over a Target, the stretch one first when the result reached it.
const targetWords = (
  seconds: number,
  { minimum, stretch }: Targets,
  clock: Clock
): { readonly met: boolean; readonly words: string } | undefined => {
  if (stretch !== null && seconds <= stretch)
    return {
      met: true,
      words: `under your ${formatRaceTime(stretch, clock)} stretch Target`,
    }
  if (minimum === null) return undefined
  return seconds <= minimum
    ? {
        met: true,
        words: `under your ${formatRaceTime(minimum, clock)} Target`,
      }
    : {
        met: false,
        words: `slower than your ${formatRaceTime(minimum, clock)} Target`,
      }
}

const NOT_UNDONE =
  'One race can go wrong for many reasons, and it does not undo the training.'

/**
 * One or two sentences on how the race went: against the Forecast first,
 * then the Target. A result slower than both is said plainly, with why one
 * race does not undo the training, and never blames the Athlete.
 */
export const verdictOf = (race: RaceRow, event: GoalEventRow): string => {
  const targets = targetsOf(event)
  const clock = clockOf(race, targets)
  const against = againstForecast(race)
  const target = targetWords(race.resultSeconds, targets, clock)
  const finished =
    targets.minimum === null
      ? 'you reached your Target of finishing'
      : undefined
  if (against === undefined || race.forecast === null) {
    if (target === undefined) return 'You finished it, your Target.'
    return target.met
      ? `${capital(target.words)}.`
      : `${capital(target.words)}. ${NOT_UNDONE}`
  }
  const range = formatRaceRange(
    race.forecast.fastestSeconds,
    race.forecast.slowestSeconds,
    clock
  )
  if (against === 'slower') {
    const lead = `Slower than your Forecast of ${range}`
    return target?.met === true
      ? `${lead}, and still ${target.words}.`
      : `${lead}. ${NOT_UNDONE}`
  }
  const lead =
    against === 'within' ? 'Inside your Forecast' : 'Faster than your Forecast'
  const then = target?.words ?? finished
  if (then === undefined) return `${lead}.`
  return target?.met === false
    ? `${lead}, though ${then}.`
    : `${lead}, and ${then}.`
}

const capital = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1)

/**
 * The result, the Forecast's range and each time Target on one axis, with a
 * margin either side so no mark sits on the edge, and all of it in words.
 */
export const barOf = (race: RaceRow, event: GoalEventRow): RaceBar => {
  const targets = targetsOf(event)
  const clock = clockOf(race, targets)
  const { forecast, resultSeconds } = race
  const values = [
    resultSeconds,
    ...(forecast === null
      ? []
      : [forecast.fastestSeconds, forecast.slowestSeconds]),
    ...[targets.minimum, targets.stretch].filter(
      (n): n is number => n !== null
    ),
  ]
  const low = Math.min(...values)
  const high = Math.max(...values)
  // A margin of a sixth of the span, and at least 1% of the result, so a lone mark still has room.
  const margin = Math.max((high - low) / 6, resultSeconds / 100)
  const lo = low - margin
  const at = (seconds: number) => (seconds - lo) / (high + margin - lo)
  const time = (seconds: number) => formatRaceTime(seconds, clock)
  // The Target first, then the stretch Target, in the order the row under the bar names them.
  const ticks: BarTick[] = [
    ...(targets.minimum === null
      ? []
      : [
          {
            at: at(targets.minimum),
            time: time(targets.minimum),
            role: 'Target',
          },
        ]),
    ...(targets.stretch === null
      ? []
      : [
          {
            at: at(targets.stretch),
            time: time(targets.stretch),
            role: 'Stretch',
          },
        ]),
  ]
  const range =
    forecast === null
      ? undefined
      : formatRaceRange(forecast.fastestSeconds, forecast.slowestSeconds, clock)
  const against = againstForecast(race)
  const spoken = [
    formatResult(resultSeconds),
    range === undefined || against === undefined
      ? undefined
      : `${against === 'within' ? 'inside' : `${against} than`} the Forecast of ${range}`,
    targets.minimum === null
      ? undefined
      : `${resultSeconds <= targets.minimum ? 'under' : 'slower than'} the ${time(targets.minimum)} Target`,
    targets.stretch === null
      ? undefined
      : `${resultSeconds <= targets.stretch ? 'under' : 'slower than'} the ${time(targets.stretch)} stretch Target`,
  ].filter((part): part is string => part !== undefined)
  return {
    result: at(resultSeconds),
    band:
      forecast === null || range === undefined
        ? undefined
        : {
            from: at(forecast.fastestSeconds),
            to: at(forecast.slowestSeconds),
            words: range,
          },
    ticks,
    label: keepTogether(`${spoken.join(', ')}.`),
  }
}

const SPORT_GOAL_EVENTS: Readonly<Record<string, string>> = {
  running: 'running Goal Event',
  cycling: 'cycling Goal Event',
}

/**
 * What the Forecast takes from the race, as the engine counts it: a race
 * never moves its own Goal Event's Forecast, and moves every later one in
 * its Sport by how it compared with the training before it, at most 5%.
 * Undefined when the next Forecast was worked out after the race and still
 * does not count it, since the phone cannot say why.
 */
export const learnedOf = (
  race: RaceRow,
  event: GoalEventRow,
  later:
    | { readonly name: string; readonly forecast: ForecastRow | undefined }
    | undefined
): string | undefined => {
  const capped =
    againstForecast(race) === 'slower'
      ? ' One race moves a Forecast by 5% at most, so one hard day cannot swing it.'
      : ''
  if (later === undefined)
    return `Your next ${SPORT_GOAL_EVENTS[event.sport] ?? 'Goal Event'}'s Forecast will count this race alongside your training.${capped}`
  const { forecast } = later
  if (forecast === undefined || forecast.day < event.date)
    return `Your ${later.name} Forecast counts this race alongside your training the next time TrainWise works it out.${capped}`
  const counted = forecast.factors.some(({ code }) => code === 'races')
  if (!counted || forecast.today === null) return undefined
  return keepTogether(
    `Your ${later.name} Forecast now counts this race alongside your training. Its range today is ${formatRaceRange(forecast.today.fastestSeconds, forecast.today.slowestSeconds)}.${capped}`
  )
}

const recoveryReason = (proposal: ProposalRow, goalEventId: string) =>
  proposal.reasons.find(
    ({ code, params }) =>
      code === 'race-recovery' && params.goalEvent === goalEventId
  )

const days = (n: number) => (n === 1 ? '1 easy day' : `${n} easy days`)

/**
 * The recovery Proposal offered for the race, the newest first, while it
 * waits or once approved on this phone; one declined, or gone from the
 * phone once answered, shows nothing.
 */
export const recoveryOf = (
  proposals: readonly ProposalRow[],
  event: GoalEventRow,
  today: string
): RecoveryView | undefined => {
  const offered = proposals.filter(
    (proposal) => recoveryReason(proposal, event.id) !== undefined
  )
  // Hermes has no toSorted, so the filtered copy is sorted in place.
  offered.sort((a, b) => b.draftedAt.getTime() - a.draftedAt.getTime())
  const proposal = offered.find(({ answer }) => answer !== 'declined')
  if (proposal === undefined || offered[0]?.answer === 'declined')
    return undefined
  const params = recoveryReason(proposal, event.id)?.params ?? {}
  const until = typeof params.until === 'string' ? params.until : undefined
  const minutes =
    typeof params.minutes === 'number' ? params.minutes : undefined
  if (until === undefined || minutes === undefined) return undefined
  const noRunning =
    typeof params.noRunningUntil === 'string'
      ? params.noRunningUntil
      : undefined
  const after = (day: string) => longDayOf(addDays(day, 1), today)
  return {
    proposalId: proposal.id,
    waiting: proposal.answer === null,
    title: `${days(daysBetween(event.date, until))}, then back to your plan`,
    body: keepTogether(
      [
        `Sized to your race of ${formatDuration(minutes * 60)}.`,
        noRunning === undefined
          ? `Nothing hard until ${after(until)}.`
          : `No running until ${after(noRunning)}, and nothing hard until ${after(until)}.`,
      ].join(' ')
    ),
  }
}

const nextFor = (insights: readonly InsightRow[], goalEventId: string) =>
  insights.find(
    ({ kind, reason }) =>
      kind === 'next-goal-event' && reason.params.goalEvent === goalEventId
  )

/** The race recap of a Goal Event, or undefined while the phone holds no race for it. */
export const raceRecapView = (
  inputs: RaceInputs,
  goalEventId: string,
  today: string
): RaceRecapView | undefined => {
  const race = inputs.races.find((each) => each.goalEventId === goalEventId)
  const event = inputs.goalEvents.find(({ id }) => id === goalEventId)
  if (race === undefined || event === undefined) return undefined
  const ahead = inputs.goalEvents.filter(
    ({ sport, date }) =>
      sport === event.sport && date > event.date && date >= today
  )
  ahead.sort((a, b) => a.date.localeCompare(b.date))
  const later = ahead[0]
  return {
    goalEventId,
    heading: keepTogether(
      `${event.name} · ${formatDistance(event.distanceMeters)} · ${formatRecentDay(dateOf(event.date), dateOf(today))}`
    ),
    time: formatResult(race.resultSeconds),
    verdict: keepTogether(verdictOf(race, event)),
    bar: barOf(race, event),
    learned: learnedOf(
      race,
      event,
      later === undefined
        ? undefined
        : {
            name: later.name,
            forecast: inputs.forecasts.find(
              ({ goalEventId: id }) => id === later.id
            ),
          }
    ),
    recovery: recoveryOf(inputs.proposals, event, today),
    next: nextFor(inputs.insights, goalEventId)?.id,
  }
}

/** What Home shows of a race: its recap while that holds, or the question of what is next once recovery is over. */
export interface HomeRace {
  readonly goalEventId: string
  readonly caption: string
  readonly title: string
  readonly detail: string
}

const SHORT_AGAINST: Readonly<Record<AgainstForecast, string>> = {
  faster: 'faster than your Forecast',
  within: 'inside your Forecast',
  slower: 'slower than your Forecast',
}

/** The race Home leads with, the newest first, or undefined with no recap or question waiting. */
export const homeRace = (
  inputs: RaceInputs,
  today: string
): HomeRace | undefined => {
  const about = inputs.insights.filter(
    ({ reason }) => typeof reason.params.goalEvent === 'string'
  )
  // The question of what is next comes after the recap, so it leads once raised; then the newest.
  about.sort(
    (a, b) =>
      Number(b.kind === 'next-goal-event') -
        Number(a.kind === 'next-goal-event') ||
      b.raisedOn.localeCompare(a.raisedOn)
  )
  const insight = about[0]
  const goalEventId = String(insight?.reason.params.goalEvent)
  const race = inputs.races.find((each) => each.goalEventId === goalEventId)
  const event = inputs.goalEvents.find(({ id }) => id === goalEventId)
  if (insight === undefined || race === undefined || event === undefined)
    return undefined
  const day = formatRecentDay(dateOf(event.date), dateOf(today))
  if (insight.kind === 'next-goal-event')
    return {
      goalEventId,
      caption: `After ${event.name}`,
      title: 'Recovery is done. What is next?',
      detail: 'Add your next Goal Event, and TrainWise plans towards it.',
    }
  const against = againstForecast(race)
  return {
    goalEventId,
    caption: `Your race · ${day}`,
    title: event.name,
    detail: keepTogether(
      against === undefined
        ? formatResult(race.resultSeconds)
        : `${formatResult(race.resultSeconds)}, ${SHORT_AGAINST[against]}`
    ),
  }
}
