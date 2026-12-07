import { describe, expect, it } from 'vitest'

import { conditionByDay, effectOf } from './condition'

const at = (day: number, hour = 7) => new Date(2026, 11, day, hour)

describe('conditionByDay', () => {
  /*
   * Worked by hand, with e^(-1/42) = 0.976472 and e^(-1/7) = 0.866878:
   * day 1, a load of 100: Fitness 100 × 0.023528 = 2.3528, Fatigue 100 × 0.133122 = 13.3122;
   * day 2, rest: Fitness 2.3528 × 0.976472 = 2.2975, Fatigue 13.3122 × 0.866878 = 11.5401;
   * day 3, loads of 30 and 20: Fitness 2.2975 + (50 - 2.2975) × 0.023528 = 3.4198,
   * Fatigue 11.5401 + (50 - 11.5401) × 0.133122 = 16.6599.
   */
  it('moves Fitness and Fatigue towards each day’s Training Load, at their own pace', () => {
    const days = conditionByDay(
      [
        { startedAt: at(1), trainingLoad: 100 },
        { startedAt: at(3, 7), trainingLoad: 30 },
        { startedAt: at(3, 18), trainingLoad: 20 },
      ],
      at(3, 21)
    )

    expect(days.map(({ day }) => day)).toEqual([
      new Date(2026, 11, 1),
      new Date(2026, 11, 2),
      new Date(2026, 11, 3),
    ])
    const expected = [
      [2.3528, 13.3122, -10.9594],
      [2.2975, 11.5401, -9.2426],
      [3.4198, 16.6599, -13.2401],
    ]
    days.forEach(({ fitness, fatigue, form }, index) => {
      const [fit, tired, fresh] = expected[index] ?? []
      expect(fitness).toBeCloseTo(fit ?? Number.NaN, 4)
      expect(fatigue).toBeCloseTo(tired ?? Number.NaN, 4)
      expect(form).toBeCloseTo(fresh ?? Number.NaN, 4)
    })
  })

  it('carries on to today through days with no Activity', () => {
    const days = conditionByDay(
      [{ startedAt: at(1), trainingLoad: 100 }],
      at(8)
    )

    expect(days).toHaveLength(8)
    // 13.3122 × e^(-1) = 4.897: a week's rest takes Fatigue down by about two thirds.
    expect(days.at(-1)?.fatigue).toBeCloseTo(4.897, 3)
  })

  it('counts an Activity without a Training Load as nothing, and has nothing without Activities', () => {
    expect(
      conditionByDay([{ startedAt: at(1), trainingLoad: null }], at(1))
    ).toEqual([{ day: new Date(2026, 11, 1), fitness: 0, fatigue: 0, form: 0 }])
    expect(conditionByDay([], at(1))).toEqual([])
  })
})

describe('effectOf', () => {
  it('is what one Activity adds on its own day', () => {
    const effect = effectOf(81)
    // 81 × 0.023528 = 1.9058 and 81 × 0.133122 = 10.7829.
    expect(effect.fitness).toBeCloseTo(1.9058, 4)
    expect(effect.fatigue).toBeCloseTo(10.7829, 4)
  })
})
