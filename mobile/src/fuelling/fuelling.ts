import {
  fuellingCount,
  type FuellingStep,
  fuellingWords,
} from '@repo/contracts'

// A soft hyphen, so at the largest text size on a narrow phone the longest word breaks with a hyphen rather than at whatever letter reaches the edge.
const breakable = (words: string): string =>
  words.replaceAll('carbohydrate', 'carbo\u00adhydrate')

const WHEN: Readonly<Record<string, string>> = {
  'days-before': 'Days before',
  'evening-before': 'Evening before',
  morning: 'Race morning',
  before: 'Before',
  during: 'During',
  after: 'After',
}

// Race order, and on race day the morning and during first, as what is still to come.
const ORDER = ['days-before', 'evening-before', 'morning', 'during', 'after']
const WORKOUT_ORDER = ['before', 'during', 'after']
const RACE_DAY_ORDER = [
  'morning',
  'during',
  'after',
  'days-before',
  'evening-before',
]

export interface FuellingItem {
  readonly code: string
  readonly text: string
  /** The grams behind a carbohydrate line, which a Workout shows under it. */
  readonly detail?: string
  readonly ticked: boolean
}

export interface FuellingGroup {
  readonly when: string
  readonly title: string
  readonly items: readonly FuellingItem[]
}

export interface Fuelling {
  readonly groups: readonly FuellingGroup[]
  /** "2 of 8 done". */
  readonly progress: string
}

const groupsOf = (
  steps: readonly FuellingStep[],
  order: readonly string[],
  itemsOf: (step: FuellingStep) => FuellingItem[]
): FuellingGroup[] =>
  order.flatMap((when): FuellingGroup[] => {
    const title = WHEN[when]
    const items = steps.flatMap((step) =>
      step.when === when ? itemsOf(step) : []
    )
    return title === undefined || items.length === 0
      ? []
      : [{ when, title, items }]
  })

/** The Fuelling Checklist in groups by when, worded, with each step's tick; on race day the morning comes first. */
export const fuellingChecklist = (
  steps: readonly FuellingStep[],
  ticked: readonly string[],
  raceDay: boolean
): Fuelling => {
  const groups = groupsOf(steps, raceDay ? RACE_DAY_ORDER : ORDER, (step) => {
    const words = fuellingWords(step)
    if (words === undefined) return []
    return [
      {
        code: step.code,
        text: breakable(
          words.detail === undefined
            ? words.text
            : `${words.text}: ${words.detail}`
        ),
        ticked: ticked.includes(step.code),
      },
    ]
  })
  const items = groups.flatMap((group) => group.items)
  const done = items.filter((item) => item.ticked).length
  return { groups, progress: `${done} of ${items.length} done` }
}

/** How to fuel a long Workout, worded, before, during and after, the count to take first; empty when it needs none or came from an older API. */
export const workoutFuelling = (
  steps: readonly FuellingStep[] | undefined
): readonly FuellingGroup[] =>
  groupsOf(steps ?? [], WORKOUT_ORDER, (step) => {
    const words = fuellingWords(step)
    const count = fuellingCount(step)
    return [
      ...(count === undefined
        ? []
        : [{ code: `${step.code}-count`, text: count, ticked: false }]),
      ...(words === undefined
        ? []
        : [
            {
              code: step.code,
              text: breakable(words.text),
              ...(words.detail === undefined
                ? {}
                : { detail: breakable(words.detail) }),
              ticked: false,
            },
          ]),
    ]
  })

export const NOT_ADVICE =
  'General endurance guidance, not medical or dietary advice. If a condition changes what you may eat or drink, follow your own professional’s advice.'
