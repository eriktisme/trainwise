import { covers } from './calendar'
import { type Day, dayNumber, dayOf, mondayOf } from './days'
import type {
  EnduranceSport,
  PlanInput,
  PlannedSport,
  Priority,
  StrengthFocus,
} from './inputs'
import type { SeasonPlan } from './plan'
import { planSeason, plansStrength, type WhatIf } from './plan-season'

/*
 * A Scenario: a "what if" planned on a copy of the Athlete's inputs, by the
 * same planSeason that plans the real Season Plan, so it is never a guess.
 * It changes nothing it is given.
 */

/** A what-if the Athlete may explore, as PRODUCT.md section 15.2 asks them. */
export type ScenarioChange =
  /** That many hours a Week more of a Sport, or fewer when negative. */
  | {
      readonly kind: 'sport-hours'
      readonly sport: EnduranceSport
      readonly hours: number
    }
  /** No training at all in the Week starting on that Monday. */
  | { readonly kind: 'miss-week'; readonly weekOf: Day }
  | {
      readonly kind: 'goal-event-priority'
      readonly goalEventId: string
      readonly priority: Priority
    }
  /** One more strength session a Week: a first where none is planned, a second where one is. */
  | { readonly kind: 'another-strength' }
  /** Each Week aims for this share of its usual Training Load. */
  | { readonly kind: 'less-volume'; readonly share: number }
  /** Every strength session built for this Strength Focus. */
  | { readonly kind: 'strength-focus'; readonly focus: StrengthFocus }

/** Why a Scenario cannot be planned, as a code and its numbers, which the app words. */
export interface ScenarioRefusal {
  readonly code:
    | 'week-not-ahead'
    | 'week-outside-plan'
    | 'week-off-already'
    | 'goal-event-not-found'
    | 'goal-event-passed'
    | 'same-priority'
    | 'goal-event-during-interruption'
    | 'too-few-hours'
    | 'sport-not-trained'
    | 'no-strength'
    | 'same-strength-focus'
  readonly params: Readonly<Record<string, string | number>>
}

export interface PlannedScenario {
  /** The Athlete's inputs with the change made, which every rule is checked against; nothing else in it moves. */
  readonly input: PlanInput
  readonly plan: SeasonPlan
}

/** The ID of the time off a missed Week plans, which reasons such as `interruption` name. */
export const SCENARIO_INTERRUPTION = 'scenario'

/** Fewer hours a Week than this leave no plan worth comparing. */
export const LEAST_HOURS = 1

const refused = (
  code: ScenarioRefusal['code'],
  params: ScenarioRefusal['params'] = {}
): { readonly refused: ScenarioRefusal } => ({ refused: { code, params } })

const enduranceOf = (plan: SeasonPlan): EnduranceSport[] => {
  const sports = new Set(
    plan.phases
      .flatMap((phase) => phase.weeks)
      .flatMap((week) => week.workouts)
      .map((workout) => workout.sport)
  )
  return (['running', 'cycling'] as const).filter((sport) => sports.has(sport))
}

/** The inputs and what-if a change plans from, or why it cannot be planned. */
const changed = (
  input: PlanInput,
  change: ScenarioChange,
  plan: SeasonPlan,
  today: Day
):
  | { readonly input: PlanInput; readonly whatIf: WhatIf }
  | { readonly refused: ScenarioRefusal } => {
  switch (change.kind) {
    case 'sport-hours': {
      const hours = input.availability.hoursPerWeek + change.hours
      if (hours < LEAST_HOURS) return refused('too-few-hours', { hours })
      if (change.hours < 0 && !enduranceOf(plan).includes(change.sport))
        return refused('sport-not-trained', { sport: change.sport })
      return {
        input: {
          ...input,
          availability: { ...input.availability, hoursPerWeek: hours },
        },
        whatIf: { sportHours: { sport: change.sport, hours: change.hours } },
      }
    }
    case 'miss-week': {
      const monday = dayNumber(change.weekOf)
      // Only a whole Week still to come, so nothing already done or on the watch today is missed.
      if (mondayOf(monday) !== monday || monday <= dayNumber(today))
        return refused('week-not-ahead', { weekOf: change.weekOf })
      const weeks = plan.phases.flatMap((phase) => phase.weeks)
      if (!weeks.some((week) => week.startsOn === change.weekOf))
        return refused('week-outside-plan', { weekOf: change.weekOf })
      const days = Array.from({ length: 7 }, (_, i) => monday + i)
      const off = input.interruptions.find((each) =>
        days.every((n) => covers(each, n))
      )
      if (off !== undefined)
        return refused('week-off-already', {
          weekOf: change.weekOf,
          interruption: off.id,
        })
      return {
        input: {
          ...input,
          interruptions: [
            ...input.interruptions,
            {
              id: SCENARIO_INTERRUPTION,
              type: 'busy',
              startsOn: change.weekOf,
              endsOn: dayOf(monday + 6),
              restriction: null,
            },
          ],
        },
        whatIf: { withinLimit: true },
      }
    }
    case 'goal-event-priority': {
      const event = input.goalEvents.find(({ id }) => id === change.goalEventId)
      if (event === undefined)
        return refused('goal-event-not-found', {
          goalEvent: change.goalEventId,
        })
      if (event.date <= today)
        return refused('goal-event-passed', { goalEvent: event.id })
      if (event.priority === change.priority)
        return refused('same-priority', {
          goalEvent: event.id,
          priority: event.priority,
        })
      // No Priority trains through time off, as no Goal Event overrides an Interruption; pain alone keeps it in the plan.
      const blocking = input.interruptions.find(
        (each) => each.type !== 'pain' && covers(each, dayNumber(event.date))
      )
      if (blocking !== undefined)
        return refused('goal-event-during-interruption', {
          goalEvent: event.id,
          interruption: blocking.id,
        })
      return {
        input: {
          ...input,
          goalEvents: input.goalEvents.map((each) =>
            each.id === event.id ? { ...each, priority: change.priority } : each
          ),
        },
        whatIf: {},
      }
    }
    case 'another-strength': {
      if (plansStrength(input))
        return { input, whatIf: { strengthTwice: true } }
      // Strength chosen alongside the Sports the plan already trains, so nothing else changes.
      const sports: PlannedSport[] = [
        ...(input.sports ?? enduranceOf(plan)).filter(
          (sport) => sport !== 'strength'
        ),
        'strength',
      ]
      return { input: { ...input, sports }, whatIf: {} }
    }
    case 'strength-focus': {
      if (!plansStrength(input)) return refused('no-strength')
      if ((input.strengthFocus ?? 'lower body') === change.focus)
        return refused('same-strength-focus', { focus: change.focus })
      return { input: { ...input, strengthFocus: change.focus }, whatIf: {} }
    }
  }
  return { input, whatIf: { volume: change.share } }
}

/**
 * Plans the Scenario on a copy of `input`, the Athlete's inputs from the
 * first day of `plan`, their current Season Plan, so with nothing changed it
 * plans that Season Plan again. `today` is the Athlete's, which a missed
 * Week must come after. `from` is the Monday more hours, less volume or more
 * strength start, so those Weeks grow from the ones the Athlete keeps.
 */
export const planScenario = (
  input: PlanInput,
  change: ScenarioChange,
  plan: SeasonPlan,
  today: Day,
  from?: Day
): PlannedScenario | { readonly refused: ScenarioRefusal } => {
  const made = changed(input, change, plan, today)
  if ('refused' in made) return made
  return {
    input: made.input,
    plan: planSeason(made.input, { ...made.whatIf, from }),
  }
}
