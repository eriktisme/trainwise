import { describe, expect, it } from 'vitest'

import { painAdvice, type PainReported } from './advice'

const SEE = /see a doctor or physiotherapist/

const on = (reported: PainReported, id = 'new', reportedOn = '2027-01-07') => ({
  ...reported,
  id,
  reportedOn,
})

describe('what the athlete is told to do', () => {
  it.each([
    { area: 'knee', severity: 'severe', changesMovement: false },
    { area: 'foot-ankle', severity: 'mild', changesMovement: true },
    { area: 'chest', severity: 'mild', changesMovement: false },
  ] as const)(
    'stops training and sees a professional: $area, $severity, moving changed $changesMovement',
    (report) => {
      const advice = painAdvice(on(report), [])

      expect(advice).toMatchObject({
        stop: true,
        title: 'Stop training, and see a professional',
        today: 'No training today.',
      })
    }
  )

  it('tells chest pain to call for help now, and nothing else to', () => {
    const chest = painAdvice(
      on({ area: 'chest', severity: 'mild', changesMovement: false }),
      []
    )
    const knee = painAdvice(
      on({ area: 'knee', severity: 'severe', changesMovement: false }),
      []
    )

    expect(chest.urgent).toMatch(/call your local emergency number now/)
    expect(knee.urgent).toBeUndefined()
  })

  it.each([
    ['knee', 'moderate', 'Rest from running for 5 days', 'No running today.'],
    [
      'back',
      'moderate',
      'Keep it easy for 5 days',
      'Only easy training today, or rest.',
    ],
    [
      'shin-calf',
      'mild',
      'Keep it easy for 3 days',
      'Only easy training today, or rest.',
    ],
  ] as const)(
    'eases %s pain that is %s, and says when to see a professional',
    (area, severity, title, today) => {
      const advice = painAdvice(
        on({ area, severity, changesMovement: false }),
        []
      )

      expect(advice).toMatchObject({ stop: false, title, today })
      expect(advice.body).toMatch(SEE)
    }
  )

  it('keeps to the stricter rule of earlier pain still running', () => {
    const knee = on(
      { area: 'knee', severity: 'severe', changesMovement: false },
      'knee',
      '2027-01-05'
    )

    const back = painAdvice(
      on({ area: 'back', severity: 'mild', changesMovement: false }),
      [knee]
    )

    expect(back).toMatchObject({
      stop: true,
      title: 'Stop training, and see a professional',
      today: 'No training today.',
    })
  })
})
