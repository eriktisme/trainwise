import {
  type GoalEvent,
  type Proposal,
  shareDone,
} from '@/domain/contexts/planning'
import type { Forecast, Workout } from '@/domain/engine'

import { addDays, mondayOf, weekdayOf } from './clock'
import { type Observation, proposalFor } from './observations'
import type { Simulation } from './run'

/*
 * The season as plain text, Week by Week, one decision to a line, so a
 * reviewer reads what an engine change did to a season as a diff.
 */

interface AnyReason {
  readonly code: string
  readonly params: Readonly<Record<string, string | number>>
}

/** Goal Events by name, since their IDs say nothing to a reader. */
type Names = ReadonlyMap<string, string>

// Sorted by name, since a store may give the params back in another order.
const reasonText = ({ code, params }: AnyReason, names: Names): string => {
  const parts = Object.keys(params)
    .toSorted()
    // A Workout's ID says nothing to a reader and changes with the Athlete.
    .filter((key) => key !== 'workout')
    .map((key) => {
      const value = params[key] ?? ''
      return `${key}=${names.get(String(value)) ?? value}`
    })
  return parts.length === 0 ? code : `${code}(${parts.join(' ')})`
}

const reasonsText = (reasons: readonly AnyReason[], names: Names): string =>
  reasons.length === 0
    ? ''
    : ` [${reasons.map((each) => reasonText(each, names)).join(', ')}]`

const clock = (seconds: number): string => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.round(seconds % 60)
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

const dayText = (day: string): string => `${weekdayOf(day)} ${day}`

const workoutText = (workout: Workout): string =>
  workout.kind === 'goal-event'
    ? `${workout.sport} Goal Event`
    : `${workout.sport} ${workout.kind} ${workout.template} ${workout.minutes}' load ${workout.trainingLoad}`

// The codes a Workout was changed with, not the ones it was planned with.
const CHANGE_CODES = new Set([
  'moved',
  'swapped',
  'shortened',
  'eased',
  'builds-back',
  'rescheduled',
  'makes-room',
  'room-for-test',
  'eased-for-readiness',
  'shortened-for-readiness',
  'swapped-for-readiness',
  'pain-eased',
])

const changeText = (
  { before, after }: Proposal['changes'][number],
  names: Names
): string => {
  const what =
    after === null
      ? 'removed'
      : `${dayText(after.date)} ${workoutText(after)}${reasonsText(
          after.reasons.filter(({ code }) => CHANGE_CODES.has(code)),
          names
        )}`
  return `${before ?? 'new'} -> ${what}`
}

const targetText = (target: GoalEvent['minimumTarget'] | null): string =>
  target === null
    ? 'none'
    : target.kind === 'finish'
      ? 'finish'
      : clock(target.seconds)

export const forecastText = (
  name: string,
  forecast: Forecast,
  names: Names
): string => {
  if (forecast.kind === 'none')
    return `${name}: no forecast${reasonsText(forecast.gaps, names)}`
  const { onTheDay } = forecast
  const targets = forecast.targets
    .map(({ which, outlook }) => `${which} ${outlook}`)
    .join(', ')
  return `${name}: ${clock(onTheDay.likelySeconds)} (${clock(onTheDay.fastestSeconds)} to ${clock(onTheDay.slowestSeconds)}), ${forecast.confidence}${targets === '' ? '' : `; ${targets}`}`
}

const oneDecimal = (value: number): string => value.toFixed(1)

// Power in watts; pace, held in metres per second, as a run reads it, per kilometre.
const thresholdText = (measure: string, value: number): string =>
  measure === 'power' ? `${Math.round(value)} W` : `${clock(1000 / value)}/km`

const lineOf = (observation: Observation, names: Names): string[] => {
  switch (observation.kind) {
    case 'event':
      return [`  ${dayText(observation.day)}  EVENT ${observation.label}`]
    case 'season plan': {
      const { version, answer } = observation
      const weeks = version.plan.phases.flatMap((phase) => phase.weeks)
      return [
        `  ${dayText(observation.day)}  Season Plan ${answer}: ${version.plan.startsOn} to ${version.plan.phases.at(-1)?.endsOn ?? version.plan.startsOn}, ${weeks.length} Weeks, ${version.plan.phases.map(({ kind }) => kind).join(' ')}${reasonsText(version.plan.tradeOffs, names)}`,
      ]
    }
    case 'readiness': {
      const { first, readiness, checkIn } = observation
      const judged = (judgement: string | null) => judgement ?? 'not judged'
      // A ready morning with nothing asked is most mornings, so it stays quiet.
      if (readiness.judgement === 'ready' && checkIn === null) return []
      const asked =
        checkIn === null
          ? ''
          : `; Check-in ${checkIn.answers.map(({ question, answer }) => `${question}=${answer}`).join(' ')}, then ${judged(readiness.judgement)}`
      return [
        `  ${dayText(observation.day)}  Readiness ${judged(first.judgement)}${reasonsText(first.reasons, names)}${asked}`,
      ]
    }
    case 'proposal': {
      const { status, proposal, withdrawn } = observation
      // Nothing to answer, or one already waiting, is no decision; a skip has a line of its own.
      if (
        [
          'nothing missed',
          'already offered',
          'not offered today',
          'skipped',
        ].includes(status)
      )
        return withdrawn === 0
          ? []
          : [
              `  ${dayText(observation.day)}  ${observation.for}: ${withdrawn} withdrawn`,
            ]
      const head = `  ${dayText(observation.day)}  ${observation.for} Proposal ${status}${observation.why.length === 0 ? '' : ` (${observation.why.join(', ')})`}${withdrawn === 0 ? '' : `, ${withdrawn} withdrawn`}`
      return proposal === null
        ? [head]
        : [
            `${head}${reasonsText(proposal.reasons, names)}`,
            ...proposal.changes.map(
              (change) => `      ${changeText(change, names)}`
            ),
          ]
    }
    case 'answer':
      return [
        `  ${dayText(observation.day)}  ${observation.answer} the ${proposalFor(observation.proposal)} Proposal: ${observation.outcome}`,
      ]
    case 'threshold': {
      const { proposal } = observation
      return [
        `  ${dayText(observation.day)}  Threshold Proposal ${proposal.sport} ${proposal.measure} ${proposal.current === null ? 'none' : thresholdText(proposal.measure, proposal.current)} to ${thresholdText(proposal.measure, proposal.likely)}, ${proposal.confidence}, from ${proposal.evidence.length} Activities: ${observation.answer}, ${observation.outcome}`,
      ]
    }
    case 'skipped':
      return [
        `  ${dayText(observation.day)}  Missed Workout answered without a Proposal: ${observation.sport} of ${observation.date}${reasonsText(observation.reasons, names)}`,
      ]
    case 'missed':
      return [
        `  ${dayText(observation.day)}  ${observation.missed ? 'marked missed' : 'no longer missed'}: ${observation.sport} of ${observation.date}`,
      ]
    case 'workout': {
      const { workout, done } = observation
      if (workout.kind === 'goal-event')
        return [
          `  ${dayText(observation.day)}  race day: ${names.get(workout.goalEventId) ?? workout.goalEventId}${done === null ? '' : `, raced ${done.minutes}' load ${done.trainingLoad}`}`,
        ]
      const changed = workout.reasons.filter(({ code }) =>
        CHANGE_CODES.has(code)
      )
      return [
        `  ${dayText(observation.day)}  ${workoutText(workout)}${reasonsText(changed, names)}: ${done === null ? 'not done' : `done ${done.minutes}' load ${done.trainingLoad}`}`,
      ]
    }
    case 'insight': {
      const { insight } = observation
      return [
        `  ${dayText(observation.day)}  Insight ${insight.kind} ${observation.change}${reasonsText([insight.reason], names)}${insight.suggests === null ? '' : `, suggests a ${insight.suggests.kind}`}`,
      ]
    }
    case 'kept week': {
      const { week } = observation
      const share = shareDone(week)
      return [
        `  ${dayText(observation.day)}  Week of ${week.weekOf} ${week.kept ? 'kept' : 'not kept'}: done ${Math.round(week.doneLoad)} of ${Math.round(week.plannedLoad)} planned${share === null ? '' : `, ${Math.round(share * 100)}%`}`,
      ]
    }
    // A Week's own line and its Forecasts head and close it.
    default:
      return []
  }
}

/** The season as the report a reviewer reads, from what the run observed. */
export const renderSeason = (run: Simulation): string => {
  const names: Names = new Map(run.goalEvents.map(({ id, name }) => [id, name]))
  const lines = [
    `Fast-forwarded season of ${run.athlete.key}: ${run.athlete.description}`,
    `Seed ${run.seed}, ${run.weeks} weeks from ${run.startsOn} to the first Goal Event and on to the last, in ${run.athlete.timeZone}, engine ${run.engineVersion}, policy ${run.policy}, does ${Math.round(run.athlete.reliability * 100)}% of planned sessions`,
    ...run.goalEvents.map(
      (event) =>
        `Goal Event ${event.name}: ${event.priority} ${event.sport} ${event.distanceMeters / 1000} km on ${dayText(event.date)}, minimum ${targetText(event.minimumTarget)}, stretch ${targetText(event.stretchTarget)}`
    ),
  ]
  const byWeek = new Map<string, Observation[]>()
  for (const observation of run.observations) {
    const monday = mondayOf(
      observation.kind === 'week' ? observation.startsOn : observation.day
    )
    byWeek.set(monday, [...(byWeek.get(monday) ?? []), observation])
  }
  let number = 0
  for (const [monday, observations] of byWeek) {
    number += 1
    const week = observations.find((each) => each.kind === 'week')
    lines.push('')
    if (week?.kind === 'week') {
      const condition =
        week.condition === null
          ? ''
          : `; Fitness ${oneDecimal(week.condition.fitness)}, Fatigue ${oneDecimal(week.condition.fatigue)}, Form ${oneDecimal(week.condition.form)}`
      // The season ends on its last day, often a race day before the Week's Sunday.
      const cut =
        week.endsOn === addDays(monday, 6)
          ? ''
          : run.goalEvents.some(({ date }) => date === week.endsOn)
            ? ` to ${week.endsOn}, cut short on race day`
            : ` to ${week.endsOn}, cut short`
      lines.push(
        `Week ${number} from ${monday}${cut}: planned load ${week.plannedAtStart} at its start, ${week.planned} as each day began, done ${week.done}; ${week.workoutsDone} of ${week.workouts} Workouts done${condition}`
      )
    } else lines.push(`Week ${number} from ${monday}`)
    for (const observation of observations)
      lines.push(...lineOf(observation, names))
    // Each Goal Event's last Forecast of the Week, as the Week ended; an approval works them out again the same day.
    const ended = [
      ...new Map(
        observations.flatMap((each) =>
          each.kind === 'forecast' ? [[each.goalEventId, each] as const] : []
        )
      ).values(),
    ]
    for (const each of ended)
      if (each.kind === 'forecast')
        lines.push(
          `  Forecast ${forecastText(names.get(each.goalEventId) ?? each.goalEventId, each.forecast, names)}`
        )
  }
  lines.push('', 'At the end of the season')
  // Each Goal Event's last Forecast before it was raced, beside how the race went.
  for (const event of run.goalEvents) {
    const forecast = run.observations.findLast(
      (each) =>
        each.kind === 'forecast' &&
        each.goalEventId === event.id &&
        each.day <= event.date
    )
    const race = run.observations.find(
      (each) =>
        each.kind === 'workout' &&
        each.workout.kind === 'goal-event' &&
        each.workout.goalEventId === event.id
    )
    const raced =
      race?.kind === 'workout' && race.done !== null
        ? `; raced ${race.done.minutes}'`
        : '; not raced'
    lines.push(
      forecast?.kind === 'forecast'
        ? `  Forecast on race day ${forecastText(event.name, forecast.forecast, names)}${reasonsText(forecast.forecast.factors, names)}${raced}`
        : `  ${event.name}: no Forecast before race day${raced}`
    )
  }
  const count = (
    kind: Observation['kind'],
    test: (o: Observation) => boolean
  ) =>
    run.observations.filter((each) => each.kind === kind && test(each)).length
  lines.push(
    `  Season Plans approved: ${count('season plan', (o) => o.kind === 'season plan' && o.answer === 'approved')}`,
    `  Proposals drafted: ${count('proposal', (o) => o.kind === 'proposal' && o.status === 'drafted')}, approved: ${count('answer', (o) => o.kind === 'answer' && o.answer === 'approved' && o.outcome === 'accepted')}, declined: ${count('answer', (o) => o.kind === 'answer' && o.answer === 'declined')}`,
    `  Workouts marked missed: ${count('missed', (o) => o.kind === 'missed' && o.missed)}`,
    `  Kept Weeks: ${count('kept week', (o) => o.kind === 'kept week' && o.week.kept)} of ${count('kept week', () => true)} closed`,
    `  Insights raised: ${count('insight', (o) => o.kind === 'insight' && o.change === 'raised')}`
  )
  return `${lines.join('\n')}\n`
}
