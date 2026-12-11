import { describe, expect, it } from 'vitest'

import { type PhoneWellnessValue, recordWellness } from './record-wellness'

const NOW = new Date('2027-03-01T08:00:00Z')

const keeping = () => {
  const kept: PhoneWellnessValue[] = []
  return {
    kept,
    ports: {
      keep: async (_: string, values: readonly PhoneWellnessValue[]) => {
        kept.push(...values)
      },
    },
  }
}

describe('recording Wellness from the phone', () => {
  it('keeps a value no body produces, marked, beside the rest of its batch', async () => {
    const { kept, ports } = keeping()

    const recorded = await recordWellness(
      ports,
      {
        provider: 'apple health',
        values: [
          { day: '2027-03-01', measure: 'sleep duration', value: 26_000 },
          { day: '2027-03-01', measure: 'resting heart rate', value: 4 },
        ],
      },
      NOW
    )

    expect(recorded).toEqual({ status: 'accepted' })
    expect(kept.map(({ measure, plausible }) => [measure, plausible])).toEqual([
      ['sleep duration', true],
      ['resting heart rate', false],
    ])
  })

  it('refuses a day that has not begun anywhere, keeping none of the batch, but takes a traveller’s morning ahead of UTC', async () => {
    const { kept, ports } = keeping()
    const tokyoMorning = await recordWellness(
      ports,
      {
        provider: 'apple health',
        values: [
          { day: '2027-03-02', measure: 'sleep duration', value: 26_000 },
        ],
      },
      new Date('2027-03-01T23:00:00Z')
    )
    kept.length = 0

    const recorded = await recordWellness(
      ports,
      {
        provider: 'apple health',
        values: [
          { day: '2027-03-01', measure: 'sleep duration', value: 26_000 },
          { day: '2027-03-02', measure: 'sleep duration', value: 26_000 },
        ],
      },
      NOW
    )

    expect(tokyoMorning).toEqual({ status: 'accepted' })
    expect(recorded).toMatchObject({
      status: 'refused',
      reason: 'wellness in the future',
    })
    expect(kept).toEqual([])
  })
})
