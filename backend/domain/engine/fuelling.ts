import type { Range, Workout } from './plan'

/*
 * Fuelling: what to eat and drink around a Goal Event or a long Workout, as
 * codes and numbers the app words. Race Week's Fuelling Checklist and each
 * Workout's fuelling read the same table here; the README gives the basis.
 */

/** Carbohydrate during, in grams an hour, by how many minutes it is likely to take; none up to the first. Above 60 grams only up to what the gut has practised. */
const CARBOHYDRATE: readonly {
  readonly fromMinutes: number
  readonly grams: Range
  readonly practisedOnly: boolean
}[] = [
  { fromMinutes: 150, grams: { low: 60, high: 90 }, practisedOnly: true },
  { fromMinutes: 60, grams: { low: 30, high: 60 }, practisedOnly: false },
]

/** Taking carbohydrate every this many minutes, rather than all at once. */
const CARBOHYDRATE_EVERY_MINUTES = 20

/** Carbohydrate-rich meals for this many days before, from this many minutes of racing. */
const LOADING_DAYS = 2
const LOADING_FROM_MINUTES = 90

/** Drinking during, in millilitres an hour, to thirst, from this many minutes. */
const FLUID_MILLILITRES: Range = { low: 400, high: 800 }
const FLUID_FROM_MINUTES = 60

/** Electrolytes in what is drunk during, from this many minutes. */
const ELECTROLYTES_FROM_MINUTES = 120

/** The last meal this many hours before a race's start. */
const BREAKFAST_HOURS_BEFORE = 3

/** The meal before a Workout, this many hours before it. */
const MEAL_HOURS_BEFORE: Range = { low: 2, high: 3 }

export type FuellingCode =
  | 'carbohydrate-days-before'
  | 'meal-evening-before'
  | 'breakfast'
  | 'drink-before'
  | 'nothing-new'
  | 'meal-before'
  | 'carbohydrate-during'
  | 'drink-during'
  | 'electrolytes'
  | 'recover-after'

export type FuellingWhen =
  | 'days-before'
  | 'evening-before'
  | 'morning'
  | 'before'
  | 'during'
  | 'after'

/** One step of fuelling, as a code and its numbers, so the app words it and the Athlete ticks it. */
export interface FuellingStep {
  readonly code: FuellingCode
  readonly when: FuellingWhen
  readonly params: Readonly<Record<string, number>>
}

const step = (
  code: FuellingCode,
  when: FuellingWhen,
  params: Record<string, number> = {}
): FuellingStep => ({ code, when, params })

const during = (minutes: number): FuellingStep[] => {
  const carbohydrate = CARBOHYDRATE.find(
    ({ fromMinutes }) => minutes > fromMinutes
  )
  return [
    ...(carbohydrate === undefined
      ? []
      : [
          step('carbohydrate-during', 'during', {
            gramsLow: carbohydrate.grams.low,
            gramsHigh: carbohydrate.grams.high,
            everyMinutes: CARBOHYDRATE_EVERY_MINUTES,
            ...(carbohydrate.practisedOnly ? { practisedOnly: 1 } : {}),
          }),
        ]),
    ...(minutes > FLUID_FROM_MINUTES
      ? [
          step('drink-during', 'during', {
            millilitresLow: FLUID_MILLILITRES.low,
            millilitresHigh: FLUID_MILLILITRES.high,
            toThirst: 1,
          }),
        ]
      : []),
    ...(minutes > ELECTROLYTES_FROM_MINUTES
      ? [step('electrolytes', 'during')]
      : []),
  ]
}

/** A Goal Event's Fuelling Checklist, by how many minutes it is likely to take. */
export const raceFuelling = (minutes: number): FuellingStep[] => [
  ...(minutes > LOADING_FROM_MINUTES
    ? [step('carbohydrate-days-before', 'days-before', { days: LOADING_DAYS })]
    : []),
  step('meal-evening-before', 'evening-before'),
  step('breakfast', 'morning', { hoursBefore: BREAKFAST_HOURS_BEFORE }),
  step('drink-before', 'morning'),
  step('nothing-new', 'morning'),
  ...during(minutes),
  step('recover-after', 'after'),
]

/**
 * How to fuel a run or ride long enough to need it, by its planned minutes:
 * before, during and after. None for a shorter one, strength or a Goal
 * Event, whose own fuelling is its Race Week's.
 */
export const workoutFuelling = (workout: Workout): FuellingStep[] => {
  if (
    workout.kind === 'goal-event' ||
    (workout.sport !== 'running' && workout.sport !== 'cycling')
  )
    return []
  const fuelled = during(workout.minutes)
  if (fuelled.length === 0) return []
  return [
    step('meal-before', 'before', {
      hoursLow: MEAL_HOURS_BEFORE.low,
      hoursHigh: MEAL_HOURS_BEFORE.high,
    }),
    ...fuelled,
    step('recover-after', 'after'),
  ]
}
