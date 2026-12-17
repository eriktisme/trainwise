import type { PlannedReason } from '@repo/contracts'

import { keepTogether } from '@/format/format'
import { PHASE_NAMES } from '@/plan/season'

import { clockFor, formatRange, spokenTime } from './describe'
import type { ForecastState } from './rows'

/*
 * The line under a Workout's reason that says which Goal Event it is for and
 * what the current Phase has done to that Goal Event's range today, so each
 * Workout visibly leads somewhere.
 */

export type GoalEventTone = 'improved' | 'held' | 'slipped'

export interface GoalEventLine {
  readonly goalEventId: string
  readonly tone: GoalEventTone
  /** "For City Half Marathon." */
  readonly lead: string
  /** "This Build Phase moved your range today faster, to 1 h 41 to 1 h 45." */
  readonly change: string
  /** Both as VoiceOver says them, every time in words. */
  readonly spoken: string
}

export interface GoalEventLineFacts {
  /** The Goal Events on the phone, soonest first. */
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    readonly date: string
  }[]
  readonly forecasts: ReadonlyMap<string, ForecastState>
  /** The Phases of the Version the Workout is in. */
  readonly phases: readonly {
    readonly startsOn: string
    readonly endsOn: string
  }[]
  readonly today: string
}

const TONES: readonly string[] = ['improved', 'held', 'slipped']

const capitalise = (words: string) =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`

const isTone = (word: string | null): word is GoalEventTone =>
  word !== null && TONES.includes(word)

/**
 * The Goal Event line for a Workout, or undefined when there is nothing true
 * to say: no Goal Event ahead, no Forecast with a range today at both ends of
 * the Phase, a Forecast being worked out again, or a Workout outside the
 * Phase the Forecast speaks of. The Goal Event is the one the Workout's
 * `purpose` reason names, else the Anchor of the current Phase.
 */
export const goalEventLine = (
  workout: {
    readonly date: string
    readonly reasons: readonly PlannedReason[]
  },
  { goalEvents, forecasts, phases, today }: GoalEventLineFacts
): GoalEventLine | undefined => {
  const ahead = goalEvents.filter(({ date }) => date >= today)
  const named = workout.reasons.find(({ code }) => code === 'purpose')?.params
    .goalEvent
  const event =
    named === undefined
      ? ahead.find(({ id }) => {
          const state = forecasts.get(id)
          return typeof state === 'object' && state.phase?.anchor === true
        })
      : ahead.find(({ id }) => id === named)
  if (event === undefined) return undefined
  const forecast = forecasts.get(event.id)
  if (typeof forecast !== 'object') return undefined
  const { phase, today: range } = forecast
  if (phase === null || range === null || !isTone(phase.today)) return undefined
  // The Forecast speaks of the Phase holding today, so a Workout in another Phase says nothing of it.
  const own = phases.find(
    ({ startsOn, endsOn }) => startsOn <= workout.date && workout.date <= endsOn
  )
  if (own?.startsOn !== phase.startsOn) return undefined

  const name = PHASE_NAMES[phase.kind]
  // A Phase kind this build has no name for is still a Phase.
  const thisPhase = name === undefined ? 'this Phase' : `this ${name} Phase`
  const clock = clockFor([range.fastestSeconds, range.slowestSeconds])
  const shown = keepTogether(formatRange(range, clock))
  const said = `${spokenTime(range.fastestSeconds, clock, Math.floor)} to ${spokenTime(range.slowestSeconds, clock, Math.ceil)}`
  const change = (times: string) =>
    phase.today === 'improved'
      ? `${capitalise(thisPhase)} moved your range today faster, to ${times}.`
      : phase.today === 'held'
        ? `${capitalise(thisPhase)} has held your range today at ${times}.`
        : `Your range today slipped ${thisPhase}, to ${times}.`
  const lead = `For ${event.name}.`
  return {
    goalEventId: event.id,
    tone: phase.today,
    lead,
    change: change(shown),
    spoken: `${lead} ${change(said)}`,
  }
}
