import type { FuellingStep, Pacing, PainReport } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { fuellingChecklist } from './fuelling'
import { describePacing } from './pacing'
import { answerFor, homeRaceWeek, raceConfirm, shownPacing } from './race-week'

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

const notes = (pacing: Pacing) => describePacing(pacing)?.notes.join(' ')

const RACE = '2026-12-15'

const knee = (
  id: string,
  reportedOn: string,
  severity: PainReport['severity']
): PainReport => ({
  id,
  reportedOn,
  area: 'knee',
  severity,
  changesMovement: false,
})

describe('the Race Week Home leads to', () => {
  const events = [
    { id: '10k', name: 'City 10 km', date: RACE },
    { id: 'half', name: 'Half marathon', date: '2026-12-20' },
  ]
  const weeks = [
    { goalEventId: 'half', date: '2026-12-20' },
    { goalEventId: '10k', date: RACE },
  ]
  const phone = { events, timeOff: [] }

  it('shows from 7 days before to the day itself, the soonest first, counting from the date, and never once the day has passed', () => {
    expect(homeRaceWeek(weeks, phone, '2026-12-13')).toEqual({
      goalEventId: '10k',
      name: 'City 10 km',
      countdown: '2 days to go',
    })
    expect(homeRaceWeek(weeks, phone, RACE)?.countdown).toBe('Race day')
    expect(homeRaceWeek(weeks, phone, '2026-12-16')?.name).toBe('Half marathon')
    expect(homeRaceWeek(weeks, phone, '2026-12-07')).toBeUndefined()
    expect(homeRaceWeek(weeks, phone, '2026-12-21')).toBeUndefined()
  })

  it('stops counting down to a Goal Event removed or moved on the phone', () => {
    const moved = [{ id: '10k', name: 'City 10 km', date: '2026-12-16' }]
    const tenK = weeks.slice(1)
    expect(
      homeRaceWeek(tenK, { events: moved, timeOff: [] }, '2026-12-13')
    ).toBeUndefined()
    expect(
      homeRaceWeek(tenK, { events: [], timeOff: [] }, '2026-12-13')
    ).toBeUndefined()
  })

  it('hides a Race Week under an injury added on the phone, as the engine shows none', () => {
    const injured = {
      events,
      timeOff: [{ startsOn: '2026-12-13', endsOn: null }],
    }
    expect(homeRaceWeek(weeks.slice(1), injured, '2026-12-13')).toBeUndefined()
  })
})

describe('pacing under pain', () => {
  const both = [run(), run({ target: 'stretch', finishSeconds: 6300 })]
  const sore = knee(
    '0193f6c2-0000-7000-8000-000000000001',
    '2026-12-12',
    'moderate'
  )
  const given = raceConfirm(null, [sore], new Set(), RACE)
  const answered = (restriction: string | null) => [
    {
      goalEventId: '10k',
      painReportId: sore.id,
      restriction,
      answer: 'racing' as const,
    },
  ]

  it('shows no pacing until the Athlete says they still race, and then never the stretch Target', () => {
    expect(shownPacing(both, given, undefined)).toEqual([])
    expect(shownPacing(both, given, 'not-racing')).toEqual([])
    expect(
      shownPacing(both, given, 'racing').map(({ target }) => target)
    ).toEqual(['minimum'])
    expect(shownPacing(both, null, undefined)).toHaveLength(2)
  })

  it('a pain report saved offline hides pacing', () => {
    const offline = raceConfirm(
      null,
      [knee('0193f6c2-0000-7000-8000-000000000002', '2026-12-14', 'severe')],
      new Set(),
      RACE
    )
    expect(shownPacing(both, offline, answerFor([], '10k', offline))).toEqual(
      []
    )
  })

  it('a new Pain Report asks again', () => {
    const again = knee(
      '0193f6c2-0000-7000-8000-000000000003',
      '2026-12-13',
      'moderate'
    )
    expect(answerFor(answered('no-running'), '10k', given)).toBe('racing')
    expect(
      answerFor(
        answered('no-running'),
        '10k',
        raceConfirm(given, [sore, again], new Set(), RACE)
      )
    ).toBeUndefined()
  })

  it('a stricter restriction asks again, and so does one this build has no word for', () => {
    expect(answerFor(answered('easy-only'), '10k', given)).toBeUndefined()
    const unknown = {
      pain: sore.id,
      reportedOn: sore.reportedOn,
      restriction: 'no-racing',
    }
    expect(answerFor(answered('no-training'), '10k', unknown)).toBeUndefined()
  })

  it('lets an unsent report cover a day more, as the phone may date it a day off', () => {
    const early = knee(
      '0193f6c2-0000-7000-8000-000000000004',
      '2026-12-10',
      'moderate'
    )
    expect(raceConfirm(null, [early], new Set(), RACE)).toBeNull()
    expect(raceConfirm(null, [early], new Set([early.id]), RACE)?.pain).toBe(
      early.id
    )
  })
})

describe('a Pacing Plan', () => {
  it('names the Zones it counts in', () => {
    expect(describePacing(run())?.zone?.words).toBe('Your pace Zone 3')
    expect(describePacing(ride())?.table?.rows[1]?.spoken).toContain(
      'Your power Zone 3'
    )
  })

  it("ends a run's splits at the finish", () => {
    expect(
      describePacing(run())?.table?.rows.map(({ value }) => value)
    ).toEqual(['26:04', '1:50:00'])
  })

  it('says when a stretch ride sits in a harder band than its minimum', () => {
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
    expect(notes(blank)).toMatch(/^Ride by feel/)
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
