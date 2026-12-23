import type { Range, Workout } from './plan'

/*
 * Fuelling: what to eat and drink around a Goal Event or a long Workout, as
 * codes and numbers the app words. Race Week's Fuelling Checklist and each
 * Workout's fuelling read the same table here. General endurance guidance,
 * never medical or dietary advice, as PRODUCT.md section 7 asks: carbohydrate
 * from Thomas, Erdman and Burke (2016) and Jeukendrup (2014), fluid and
 * electrolytes from Sawka and others (2007).
 */

/**
 * Carbohydrate during, in grams an hour, by how many minutes it is likely to
 * take; none up to the first. Above 60 grams only up to what the gut has
 * practised. `perTake` is how many gels or bananas, about 25 g each, every
 * 20 minutes come to: one at 60 to 90 g an hour, half at 30 to 60.
 */
const CARBOHYDRATE: readonly {
  readonly fromMinutes: number
  readonly grams: Range
  readonly practisedOnly: boolean
  readonly perTake: number
}[] = [
  {
    fromMinutes: 150,
    grams: { low: 60, high: 90 },
    practisedOnly: true,
    perTake: 1,
  },
  {
    fromMinutes: 60,
    grams: { low: 30, high: 60 },
    practisedOnly: false,
    perTake: 0.5,
  },
]

/** Taking carbohydrate every this many minutes, rather than all at once. */
const CARBOHYDRATE_EVERY_MINUTES = 20

/** Carbohydrate-rich meals for this many days before, from this many minutes of racing. */
const LOADING_DAYS = 2
const LOADING_FROM_MINUTES = 90

/** Drinking during, in millilitres an hour, from this many minutes; to thirst, never a volume to force down, since drinking too much is a risk of its own. */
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

/**
 * How many times to take carbohydrate, every 20 minutes from the first 20
 * and none at the finish, and how many gels or bananas that comes to, whole
 * ones rounded up, so a 3-hour ride takes 8.
 */
const carbohydrateToTake = (
  minutes: number,
  perTake: number
): { readonly takes: number; readonly items: number } => {
  const takes = Math.max(Math.ceil(minutes / CARBOHYDRATE_EVERY_MINUTES) - 1, 0)
  return { takes, items: Math.ceil(takes * perTake) }
}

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
            perTake: carbohydrate.perTake,
            ...carbohydrateToTake(minutes, carbohydrate.perTake),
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
 * Event, whose own fuelling is its Race Week's. It does not build up week by
 * week, since the long sessions themselves are the practice.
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
