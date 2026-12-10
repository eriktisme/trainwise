import type { FuellingStep, Pacing } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { fuellingChecklist } from './fuelling'
import { describePacing } from './pacing'
import { homeRaceWeek, shownPacing } from './race-week'

const run = (overrides: Partial<Pacing> = {}): Pacing => ({
  sport: 'running',
  target: 'minimum',
  by: 'target-time',
  finishSeconds: 6600,
  secondsPerKm: 313,
  heartRate: null,
  zone: 3,
  zoneKind: 'pace',
  splits: [
    { meters: 5000, seconds: 1564 },
    { meters: 21_097, seconds: 6600 },
  ],
  hours: [],
  beyondMinimumBand: false,
  ...overrides,
})

const ride = (overrides: Partial<Pacing> = {}): Pacing => ({
  ...run(),
  sport: 'cycling',
  secondsPerKm: null,
  zone: null,
  zoneKind: null,
  splits: [],
  hours: [
    {
      fromHour: 1,
      toHour: 1,
      power: 175,
      heartRate: null,
      zone: 2,
      zoneKind: 'power',
    },
    {
      fromHour: 3,
      toHour: 5,
      power: 200,
      heartRate: 148,
      zone: 3,
      zoneKind: 'power',
    },
  ],
  ...overrides,
})

const CONFIRM = {
  pain: '0193f6c2-0000-7000-8000-000000000001',
  reportedOn: '2026-12-10',
  restriction: 'no-running',
}

describe('the Race Week Home leads to', () => {
  const names = new Map([
    ['10k', 'City 10 km'],
    ['half', 'Half marathon'],
  ])

  it('counts the days to go from the date, so a later day without signal still counts down', () => {
    const shown = homeRaceWeek(
      [{ goalEventId: '10k', date: '2026-12-15' }],
      names,
      '2026-12-13'
    )
    expect(shown).toEqual({
      goalEventId: '10k',
      name: 'City 10 km',
      countdown: '2 days to go',
    })
  })

  it('shows from 7 days before to the day itself, the soonest first, and never once the day has passed', () => {
    const weeks = [
      { goalEventId: 'half', date: '2026-12-20' },
      { goalEventId: '10k', date: '2026-12-15' },
    ]
    expect(homeRaceWeek(weeks, names, '2026-12-15')?.countdown).toBe('Race day')
    expect(homeRaceWeek(weeks, names, '2026-12-16')?.name).toBe('Half marathon')
    expect(homeRaceWeek(weeks, names, '2026-12-07')).toBeUndefined()
    expect(homeRaceWeek(weeks, names, '2026-12-21')).toBeUndefined()
  })
})

describe('pacing under pain', () => {
  const both = [run(), run({ target: 'stretch', finishSeconds: 6300 })]

  it('shows no pacing until the Athlete says they still race', () => {
    expect(shownPacing(both, CONFIRM, undefined)).toEqual([])
    expect(shownPacing(both, CONFIRM, 'not-racing')).toEqual([])
  })

  it('never shows the stretch Target once they race on pain', () => {
    expect(
      shownPacing(both, CONFIRM, 'racing').map(({ target }) => target)
    ).toEqual(['minimum'])
    expect(shownPacing(both, null, undefined)).toHaveLength(2)
  })
})

describe('a Pacing Plan', () => {
  it('names the Zones it counts in', () => {
    expect(describePacing(run())?.zone?.words).toBe('Your pace Zone 3')
    expect(describePacing(ride())?.table?.rows[1]?.spoken).toBe(
      'Hours 3 to 5, at most 200 W · 148 bpm, Your power Zone 3'
    )
  })

  it("ends a run's splits at the finish", () => {
    expect(
      describePacing(run())?.table?.rows.map(({ label, value }) => [
        label,
        value,
      ])
    ).toEqual([
      ['5 km', '26:04'],
      ['Finish, 21.1 km', '1:50:00'],
    ])
  })

  it('says when a stretch ride sits in a harder band than its minimum', () => {
    const notes = (pacing: Pacing) => describePacing(pacing)?.notes.join(' ')
    expect(notes(ride({ beyondMinimumBand: true }))).toContain('harder band')
    expect(notes(ride())).not.toContain('harder band')
  })

  it('is ridden by feel with no threshold to cap it, and skips a Sport it does not know', () => {
    const blank = ride({
      hours: [
        {
          fromHour: 1,
          toHour: 4,
          power: null,
          heartRate: null,
          zone: null,
          zoneKind: null,
        },
      ],
    })
    expect(describePacing(blank)?.table).toBeUndefined()
    expect(describePacing(blank)?.notes[0]).toMatch(/^Ride by feel/)
    expect(describePacing(run({ sport: 'swimming' }))).toBeUndefined()
  })
})

describe('the Fuelling Checklist', () => {
  const steps: FuellingStep[] = [
    { code: 'meal-evening-before', when: 'evening-before', params: {} },
    { code: 'breakfast', when: 'morning', params: { hoursBefore: 3 } },
    {
      code: 'carbohydrate-during',
      when: 'during',
      params: {
        gramsLow: 60,
        gramsHigh: 90,
        everyMinutes: 20,
        practisedOnly: 1,
      },
    },
    {
      code: 'drink-during',
      when: 'during',
      params: { millilitresLow: 400, millilitresHigh: 800, toThirst: 1 },
    },
    { code: 'sauna-protocol', when: 'morning', params: {} },
  ]

  it('words carbohydrate as up to what is practised, and drinking as to thirst', () => {
    const [carbohydrate, drink] =
      fuellingChecklist(steps, [], false).groups.find(
        ({ when }) => when === 'during'
      )?.items ?? []
    expect(carbohydrate?.text).toContain(
      'only up to what you have practised in training'
    )
    expect(drink?.text).toMatch(/^Drink to thirst/)
  })

  it('puts the morning first on race day, skips a step it has no words for, and counts the ticks', () => {
    const before = fuellingChecklist(steps, ['breakfast'], false)
    const raceDay = fuellingChecklist(steps, ['breakfast'], true)
    expect(before.groups.map(({ when }) => when)).toEqual([
      'evening-before',
      'morning',
      'during',
    ])
    expect(raceDay.groups.map(({ when }) => when)).toEqual([
      'morning',
      'during',
      'evening-before',
    ])
    expect(raceDay.progress).toBe('1 of 4 done')
  })
})
