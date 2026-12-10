import type { FuellingStep } from '@repo/contracts'

type Params = FuellingStep['params']

// Words for each step's code, as something to do, with no weighing and no calorie counting; a code with none is skipped.
const WORDS: Readonly<Record<string, (params: Params) => string | undefined>> =
  {
    'carbohydrate-days-before': ({ days = 2 }) =>
      `Eat more carbohydrate than usual for the ${days} days before`,
    'meal-evening-before': () =>
      'A familiar dinner, rich in carbohydrate, the evening before',
    breakfast: ({ hoursBefore = 3 }) =>
      `Breakfast about ${hoursBefore} hours before the start`,
    'drink-before': () => 'Drink with breakfast, then sip until the start',
    'nothing-new': () =>
      'Nothing new on the day: only food and drink you have tried in training',
    'carbohydrate-during': ({
      gramsLow,
      gramsHigh,
      everyMinutes = 20,
      practisedOnly,
    }) =>
      gramsLow === undefined || gramsHigh === undefined
        ? undefined
        : practisedOnly
          ? `${gramsLow} to ${gramsHigh} g of carbohydrate an hour, but only up to what you have practised in training, a little every ${everyMinutes} minutes`
          : `${gramsLow} to ${gramsHigh} g of carbohydrate an hour, a little every ${everyMinutes} minutes`,
    'drink-during': ({ millilitresLow, millilitresHigh, toThirst }) => {
      const usual =
        millilitresLow === undefined || millilitresHigh === undefined
          ? undefined
          : `${millilitresLow} to ${millilitresHigh} ml an hour`
      if (toThirst)
        return usual === undefined
          ? 'Drink to thirst, and never force more down'
          : `Drink to thirst, usually ${usual}, and never force more down`
      return usual === undefined ? undefined : `About ${usual} to drink`
    },
    electrolytes: () =>
      'Take salt with your drinks, from a sports drink or tablets',
    'recover-after': () => 'Eat and drink within the hour after you finish',
  }

const WHEN: Readonly<Record<string, string>> = {
  'days-before': 'Days before',
  'evening-before': 'Evening before',
  morning: 'Race morning',
  during: 'During',
  after: 'After',
}

// Race order, and on race day the morning and during first, as what is still to come.
const ORDER = ['days-before', 'evening-before', 'morning', 'during', 'after']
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

/** The Fuelling Checklist in groups by when, worded, with each step's tick; on race day the morning comes first. */
export const fuellingChecklist = (
  steps: readonly FuellingStep[],
  ticked: readonly string[],
  raceDay: boolean
): Fuelling => {
  const order = raceDay ? RACE_DAY_ORDER : ORDER
  const groups = order.flatMap((when): FuellingGroup[] => {
    const title = WHEN[when]
    const items = steps.flatMap((step): FuellingItem[] => {
      const text =
        step.when === when ? WORDS[step.code]?.(step.params) : undefined
      return text !== undefined
        ? [
            {
              code: step.code,
              text,
              ticked: ticked.includes(step.code),
            },
          ]
        : []
    })
    return title === undefined || items.length === 0
      ? []
      : [{ when, title, items }]
  })
  const items = groups.flatMap((group) => group.items)
  const done = items.filter((item) => item.ticked).length
  return { groups, progress: `${done} of ${items.length} done` }
}

export const NOT_ADVICE =
  'General endurance guidance, not medical or dietary advice. If a condition changes what you may eat or drink, follow your own professional’s advice.'
