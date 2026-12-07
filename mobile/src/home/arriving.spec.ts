import { describe, expect, it } from 'vitest'

import { describeArrival } from './arriving'

const on = (year: number, times: number) =>
  Array.from({ length: times }, (_, day) => new Date(year, 5, 1 + day))

describe('describeArrival', () => {
  it('shows each year so far, the oldest still arriving, while the Import runs', () => {
    const arrival = describeArrival({ status: 'running', activities: 1240 }, [
      ...on(2026, 3),
      ...on(2024, 2),
      ...on(2025, 4),
    ])

    expect(arrival).toEqual({
      count: '1,240 so far',
      years: [
        { year: 2024, count: 2, arriving: true },
        { year: 2025, count: 4, arriving: false },
        { year: 2026, count: 3, arriving: false },
      ],
      caption:
        '2025 to 2026 are in, 2024 is arriving. Each bar is a year of Activities.',
    })
  })

  it('has nothing to show once the Import is done, or with none', () => {
    expect(
      describeArrival({ status: 'done', activities: 12 }, on(2026, 1))
    ).toBeUndefined()
    expect(describeArrival(undefined, [])).toBeUndefined()
  })
})
