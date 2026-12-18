import { z } from 'zod'

/**
 * One step of fuelling, for a Race Week's Fuelling Checklist or a long
 * Workout, by its code, such as `carbohydrate-during`, and its numbers;
 * `fuellingWords` words it and skips one it has no words for. `practisedOnly` on
 * carbohydrate means up to what the Athlete has practised in training, and
 * `toThirst` on drinking means to thirst, never a volume to force down.
 * Carbohydrate's `perTake` is the gels or bananas each take comes to, and
 * `takes` and `items` how many times and how many in all.
 */
export const FuellingStep = z.object({
  code: z.string().min(1).max(64),
  /** `days-before`, `evening-before`, `morning`, `before`, `during` or `after`. */
  when: z.string().min(1).max(64),
  params: z.record(z.string().max(64), z.number()),
})

export type FuellingStep = z.infer<typeof FuellingStep>

type Params = FuellingStep['params']

/** A fuelling step in words: what to do, and for carbohydrate the grams behind it. */
export interface FuellingWords {
  readonly text: string
  readonly detail?: string
}

/*
 * Each code as something to do, food first and grams second, with no
 * weighing and no calorie counting, so the app's screens and the Coach say
 * the same; a code with none is skipped.
 */
const WORDS: Readonly<
  Record<string, (params: Params) => FuellingWords | undefined>
> = {
  'carbohydrate-days-before': ({ days = 2 }) => ({
    text: `Eat more carbohydrate than usual for the ${days} days before`,
  }),
  'meal-evening-before': () => ({
    text: 'A familiar dinner, rich in carbohydrate',
  }),
  breakfast: ({ hoursBefore = 3 }) => ({
    text: `Breakfast about ${hoursBefore} hours before the start`,
  }),
  'drink-before': () => ({
    text: 'Drink with breakfast, then sip until the start',
  }),
  'nothing-new': () => ({
    text: 'Nothing new on the day: only food and drink you have tried in training',
  }),
  'meal-before': ({ hoursLow = 2, hoursHigh = 3 }) => ({
    text: `A meal rich in carbohydrate ${hoursLow} to ${hoursHigh} hours before`,
  }),
  'carbohydrate-during': ({
    gramsLow,
    gramsHigh,
    everyMinutes = 20,
    practisedOnly,
    perTake,
  }) => {
    if (gramsLow === undefined || gramsHigh === undefined) return undefined
    const grams = `${gramsLow} to ${gramsHigh} g of carbohydrate an hour`
    const detail = practisedOnly
      ? `${grams}. Go above 60 g only as far as you have practised`
      : grams
    // An API older than `perTake` sends grams alone.
    if (perTake === undefined)
      return {
        text: `A little carbohydrate every ${everyMinutes} minutes`,
        detail,
      }
    const take =
      perTake < 1 ? 'Half a gel or half a banana' : 'A gel or a banana'
    // A no-break space, so a line never ends on the number.
    return { text: `${take} every ${everyMinutes}\u00a0minutes`, detail }
  },
  'drink-during': ({ millilitresLow, millilitresHigh, toThirst }) => {
    const usual =
      millilitresLow === undefined || millilitresHigh === undefined
        ? undefined
        : `${millilitresLow} to ${millilitresHigh} ml an hour`
    if (toThirst)
      return {
        text:
          usual === undefined
            ? 'Drink to thirst, and never force more down'
            : `Drink to thirst, about ${usual}, and never force more down`,
      }
    return usual === undefined ? undefined : { text: `About ${usual} to drink` }
  },
  electrolytes: () => ({
    text: 'Electrolytes in your bottles, from a sports drink or tablets',
  }),
  'recover-after': () => ({
    text: 'A meal with carbohydrate and protein, and a drink, within the hour',
  }),
}

/** A fuelling step in words, or undefined for a code these words do not know. */
export const fuellingWords = (step: FuellingStep): FuellingWords | undefined =>
  WORDS[step.code]?.(step.params)

/** "Take 8 gels or bananas", the count a carbohydrate step comes to, or undefined for any other step or one without a count. */
export const fuellingCount = (step: FuellingStep): string | undefined => {
  const { items } = step.params
  if (step.code !== 'carbohydrate-during' || items === undefined || items < 1)
    return undefined
  return items === 1 ? 'Take 1 gel or banana' : `Take ${items} gels or bananas`
}
