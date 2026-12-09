import { describe, expect, it } from 'vitest'

import { painAdvice } from './advice'

const SEE = /see a doctor or physiotherapist/

describe('what the athlete is told to do', () => {
  it.each([
    { area: 'knee', severity: 'severe', changesMovement: false },
    { area: 'foot-ankle', severity: 'mild', changesMovement: true },
    { area: 'chest', severity: 'mild', changesMovement: false },
  ] as const)(
    'stops training and sees a professional: $area, $severity, moving changed $changesMovement',
    (report) => {
      const advice = painAdvice(report)

      expect(advice).toMatchObject({
        stop: true,
        title: 'Stop training, and see a professional',
        today: 'No training today.',
      })
    }
  )

  it('tells chest pain to call for help now, and nothing else to', () => {
    const chest = painAdvice({
      area: 'chest',
      severity: 'mild',
      changesMovement: false,
    })
    const knee = painAdvice({
      area: 'knee',
      severity: 'severe',
      changesMovement: false,
    })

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
      const advice = painAdvice({ area, severity, changesMovement: false })

      expect(advice).toMatchObject({ stop: false, title, today })
      expect(advice.body).toMatch(SEE)
    }
  )
})
