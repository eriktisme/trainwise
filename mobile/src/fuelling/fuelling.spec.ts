import type { FuellingStep } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { workoutFuelling } from './fuelling'

const carbohydrate = (params: FuellingStep['params']): FuellingStep => ({
  code: 'carbohydrate-during',
  when: 'during',
  params,
})

// As the API sends them for a 3-hour ride, out of order, with a step this build has no words for.
const ride: FuellingStep[] = [
  { code: 'recover-after', when: 'after', params: {} },
  carbohydrate({
    gramsLow: 60,
    gramsHigh: 90,
    everyMinutes: 20,
    practisedOnly: 1,
    perTake: 1,
    takes: 8,
    items: 8,
  }),
  { code: 'electrolytes', when: 'during', params: {} },
  {
    code: 'meal-before',
    when: 'before',
    params: { hoursLow: 2, hoursHigh: 3 },
  },
  { code: 'caffeine', when: 'during', params: {} },
]

const textsOf = (steps: readonly FuellingStep[]) =>
  workoutFuelling(steps).map(({ title, items }) => [
    title,
    items.map(({ text }) => text),
  ])

describe("a Workout's fuelling", () => {
  it('reads before, during and after, the count to take first, and skips a step it has no words for', () => {
    expect(textsOf(ride)).toEqual([
      ['Before', ['A meal rich in carbo\u00adhydrate 2 to 3 hours before']],
      [
        'During',
        [
          'Take 8 gels or bananas',
          'A gel or a banana every 20\u00a0minutes',
          'Electrolytes in your bottles, from a sports drink or tablets',
        ],
      ],
      [
        'After',
        [
          'A meal with carbo\u00adhydrate and protein, and a drink, within the hour',
        ],
      ],
    ])
  })

  it('takes half a gel or banana at 30 to 60 g an hour, with the grams under it', () => {
    const [during] = workoutFuelling([
      carbohydrate({
        gramsLow: 30,
        gramsHigh: 60,
        everyMinutes: 20,
        perTake: 0.5,
        takes: 3,
        items: 2,
      }),
    ])
    expect(during?.items.map(({ text, detail }) => [text, detail])).toEqual([
      ['Take 2 gels or bananas', undefined],
      [
        'Half a gel or half a banana every 20\u00a0minutes',
        '30 to 60 g of carbo\u00adhydrate an hour',
      ],
    ])
  })
})
