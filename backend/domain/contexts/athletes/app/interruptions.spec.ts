import { describe, expect, it } from 'vitest'

import type { Interruption } from '../domain/interruption'
import {
  addInterruption,
  changeInterruption,
  endInterruption,
  keepBesideNewer,
  removeInterruption,
  takeDayOut,
} from './interruptions'
import type { AthletesInterruptions } from './ports'

const OTHER_ATHLETES = 'a5d0d5b0-0000-7000-8000-000000000099'

const inMemory = () => {
  const rows = new Map<string, Interruption>()
  let writes = 0
  const port: AthletesInterruptions = {
    find: async (id) => rows.get(id),
    add: async (interruption) => {
      if (interruption.id === OTHER_ATHLETES) return 'taken'
      if (rows.has(interruption.id)) return 'already-added'
      rows.set(interruption.id, interruption)
      writes += 1
      return 'added'
    },
    replace: async (interruption) => {
      rows.set(interruption.id, interruption)
      writes += 1
    },
    remove: async (id) => {
      rows.delete(id)
      writes += 1
    },
  }
  return { port, rows, writes: () => writes }
}

const injury: Interruption = {
  id: '0193a5d0-0000-7000-8000-000000000001',
  type: 'injury',
  startsOn: '2026-03-02',
  endsOn: null,
  restriction: 'no-running',
  easeBack: false,
  stillPossible: [],
}

const holiday: Interruption = {
  id: '0193a5d0-0000-7000-8000-000000000002',
  type: 'holiday',
  startsOn: '2026-08-01',
  endsOn: '2026-08-14',
  restriction: null,
  easeBack: false,
  stillPossible: [],
}

describe('an Interruption until cleared', () => {
  it('stays open through a change, until the Athlete ends it', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, injury)

    await changeInterruption(port, {
      ...injury,
      restriction: 'easy-cycling-only',
    })
    const open = rows.get(injury.id)
    const answer = await endInterruption(port, {
      id: injury.id,
      endsOn: '2026-04-10',
    })

    expect(open?.endsOn).toBeNull()
    expect(answer).toEqual({ outcome: 'accepted' })
    expect(rows.get(injury.id)).toEqual({
      ...injury,
      restriction: 'easy-cycling-only',
      endsOn: '2026-04-10',
    })
  })

  it('may be ended on a day already past, since an Athlete often says so later', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, { ...injury, startsOn: '2020-01-06' })

    const answer = await endInterruption(port, {
      id: injury.id,
      endsOn: '2020-02-01',
    })

    expect(answer).toEqual({ outcome: 'accepted' })
    expect(rows.get(injury.id)?.endsOn).toBe('2020-02-01')
  })
})

describe('adding, changing and ending', () => {
  it.each(['illness', 'injury', 'surgery'] as const)(
    'lets %s carry a restriction and run until cleared',
    async (type) => {
      const { port, rows } = inMemory()

      const answer = await addInterruption(port, {
        ...injury,
        type,
        endsOn: null,
        restriction: 'no-training',
      })

      expect(answer).toEqual({ outcome: 'accepted' })
      expect(rows.get(injury.id)?.type).toBe(type)
    }
  )

  it('lets two Interruptions overlap, such as a holiday during an injury', async () => {
    const { port, rows } = inMemory()

    await addInterruption(port, injury)
    const answer = await addInterruption(port, holiday)

    expect(answer).toEqual({ outcome: 'accepted' })
    expect(rows.size).toBe(2)
  })

  it('writes nothing for a repeated add, change or end', async () => {
    const { port, rows, writes } = inMemory()
    await addInterruption(port, holiday)
    await changeInterruption(port, { ...holiday, endsOn: '2026-08-10' })
    await endInterruption(port, { id: holiday.id, endsOn: '2026-08-08' })
    const before = writes()

    const answers = [
      await addInterruption(port, holiday),
      await changeInterruption(port, { ...holiday, endsOn: '2026-08-08' }),
      await endInterruption(port, { id: holiday.id, endsOn: '2026-08-08' }),
    ]

    expect(answers).toEqual(Array(3).fill({ outcome: 'accepted' }))
    expect(writes()).toBe(before)
    expect(rows.get(holiday.id)?.endsOn).toBe('2026-08-08')
  })

  it('cuts a dated Interruption short when it ends early', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, holiday)

    await endInterruption(port, { id: holiday.id, endsOn: '2026-08-05' })

    expect(rows.get(holiday.id)?.endsOn).toBe('2026-08-05')
  })
})

describe('refusing', () => {
  it.each<[string, Partial<Interruption>, string]>([
    ['an end before the start', { endsOn: '2026-07-31' }, 'ends before start'],
    [
      'a restriction on a holiday',
      { restriction: 'no-training' },
      'restriction needs medical type',
    ],
    [
      'a holiday until cleared',
      { endsOn: null },
      'until cleared needs medical type',
    ],
    [
      'travel until cleared',
      { type: 'travel', endsOn: null },
      'until cleared needs medical type',
    ],
    [
      'a restriction on a busy period',
      { type: 'busy', restriction: 'easy-only' },
      'restriction needs medical type',
    ],
    ['easing a holiday back in', { easeBack: true }, 'ease back in needs busy'],
    [
      'a busy period until cleared',
      { type: 'busy', endsOn: null },
      'until cleared needs medical type',
    ],
    [
      'Sports Still Possible during an illness',
      { type: 'illness', stillPossible: ['running'] },
      'still possible needs non-medical type',
    ],
    [
      'gear out of use until cleared',
      { type: 'gear', endsOn: null },
      'until cleared needs medical type',
    ],
  ])('%s, when it is added or changed', async (_, change, reason) => {
    const { port, rows } = inMemory()
    await addInterruption(port, holiday)

    const added = await addInterruption(port, {
      ...holiday,
      id: injury.id,
      ...change,
    })
    const changed = await changeInterruption(port, { ...holiday, ...change })

    expect(added).toEqual({ outcome: 'refused', reason })
    expect(changed).toEqual({ outcome: 'refused', reason })
    expect(rows.get(holiday.id)).toEqual(holiday)
    expect(rows.has(injury.id)).toBe(false)
  })

  it('an ID another Athlete already used', async () => {
    const { port } = inMemory()

    const answer = await addInterruption(port, {
      ...holiday,
      id: OTHER_ATHLETES,
    })

    expect(answer).toEqual({ outcome: 'refused', reason: 'already exists' })
  })

  it('changing or ending an Interruption that is not there', async () => {
    const { port } = inMemory()

    const changed = await changeInterruption(port, holiday)
    const ended = await endInterruption(port, {
      id: holiday.id,
      endsOn: '2026-08-05',
    })

    expect(changed).toEqual({ outcome: 'refused', reason: 'not found' })
    expect(ended).toEqual({ outcome: 'refused', reason: 'not found' })
  })

  it('an end that comes later than its last day, or before its start', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, holiday)

    const later = await endInterruption(port, {
      id: holiday.id,
      endsOn: '2026-08-20',
    })
    const early = await endInterruption(port, {
      id: holiday.id,
      endsOn: '2026-07-20',
    })

    expect(later).toEqual({ outcome: 'refused', reason: 'ends later' })
    expect(early).toEqual({ outcome: 'refused', reason: 'ends before start' })
    expect(rows.get(holiday.id)).toEqual(holiday)
  })
})

describe('removing', () => {
  it('takes the Interruption away for good', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, injury)

    const answer = await removeInterruption(port, { id: injury.id })

    expect(answer).toEqual({ outcome: 'accepted' })
    expect(rows.has(injury.id)).toBe(false)
  })

  it('refuses an ID that is not saved', async () => {
    const { port, writes } = inMemory()

    const answer = await removeInterruption(port, { id: injury.id })

    expect(answer).toEqual({ outcome: 'refused', reason: 'not found' })
    expect(writes()).toBe(0)
  })
})

describe('easing back in after a busy period', () => {
  const busy: Interruption = {
    ...holiday,
    type: 'busy',
    easeBack: true,
  }

  it('keeps the stored choice when a change leaves it out', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, busy)

    const { easeBack: _, ...withoutIt } = busy
    await changeInterruption(port, { ...withoutIt, endsOn: '2026-08-10' })

    expect(rows.get(busy.id)).toEqual({ ...busy, endsOn: '2026-08-10' })
  })
})

describe('Sports Still Possible', () => {
  const gear: Interruption = {
    ...holiday,
    type: 'gear',
    stillPossible: ['running'],
  }

  it('keeps the stored Sports when a change leaves them out', async () => {
    const { port, rows } = inMemory()
    await addInterruption(port, gear)

    const { stillPossible: _, ...withoutThem } = gear
    await changeInterruption(port, { ...withoutThem, endsOn: '2026-08-10' })

    expect(rows.get(gear.id)).toEqual({ ...gear, endsOn: '2026-08-10' })
  })

  it('stores each Sport once, in one order, so a repeated choice writes nothing', async () => {
    const { port, rows, writes } = inMemory()
    await addInterruption(port, {
      ...gear,
      stillPossible: ['cycling', 'running', 'cycling'],
    })
    const before = writes()

    await changeInterruption(port, {
      ...gear,
      stillPossible: ['running', 'cycling'],
    })

    expect(rows.get(gear.id)?.stillPossible).toEqual(['running', 'cycling'])
    expect(writes()).toBe(before)
  })
})

describe('a day taken out of an Interruption', () => {
  const SPLIT = '0193a5d0-0000-7000-8000-000000000003'
  const dates = (rows: Map<string, Interruption>) =>
    [...rows.values()].map(({ id, startsOn, endsOn, restriction }) => ({
      id,
      startsOn,
      endsOn,
      restriction,
    }))

  it.each([
    [
      'its first day, starting it later',
      holiday,
      '2026-08-01',
      [[holiday.id, '2026-08-02', '2026-08-14']],
    ],
    [
      'its last day, ending it sooner',
      holiday,
      '2026-08-14',
      [[holiday.id, '2026-08-01', '2026-08-13']],
    ],
    [
      'a day in its middle, splitting it',
      holiday,
      '2026-08-05',
      [
        [holiday.id, '2026-08-01', '2026-08-04'],
        [SPLIT, '2026-08-06', '2026-08-14'],
      ],
    ],
    [
      'a day after it, leaving it',
      holiday,
      '2026-08-15',
      [[holiday.id, '2026-08-01', '2026-08-14']],
    ],
    [
      'its only day, removing it',
      { ...holiday, endsOn: '2026-08-01' },
      '2026-08-01',
      [],
    ],
    [
      'a day of one until cleared, keeping its Restriction after it',
      injury,
      '2026-03-05',
      [
        [injury.id, '2026-03-02', '2026-03-04'],
        [SPLIT, '2026-03-06', null],
      ],
    ],
  ] as const)('takes out %s', async (_, interruption, day, expected) => {
    const { port, rows } = inMemory()
    await addInterruption(port, interruption)

    await takeDayOut(port, { id: interruption.id, day, splitId: SPLIT })

    expect(dates(rows)).toEqual(
      expected.map(([id, startsOn, endsOn]) => ({
        id,
        startsOn,
        endsOn,
        restriction: interruption.restriction,
      }))
    )
  })
})

describe('a late change to an illness, injury or surgery', () => {
  it.each([
    ['as strict and within its days', injury, 1],
    ['stricter', { ...injury, restriction: 'no-training' as const }, 2],
    [
      'without a restriction, so without training',
      { ...injury, restriction: null },
      2,
    ],
    ['starting earlier', { ...injury, startsOn: '2026-03-01' }, 2],
  ])('%s is kept only when it asks for more rest', async (_, late, kept) => {
    const { port, rows } = inMemory()
    await addInterruption(port, injury)

    await keepBesideNewer(port, late, holiday.id)

    expect(rows.get(injury.id)).toEqual(injury)
    expect(rows.size).toBe(kept)
  })
})
