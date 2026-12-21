import type {
  Availability,
  Command,
  CommandAnswer,
  CommandAnswers,
  CommandName,
  CommandPayload,
  Interruption,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { saveCommand, sendWaiting } from './outbox'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

let made = 0
/** Saves a change as a screen does, with the app's own applies. */
const save = <N extends CommandName>(
  db: PhoneDatabase,
  name: N,
  payload: CommandPayload<N>
): string => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-${String(made).padStart(12, '2')}`
  saveCommand(db, { id, name, payload, createdAt: new Date() })
  return id
}

const refusing =
  (refused: readonly string[]) =>
  async (commands: readonly Command[]): Promise<ApiResult<CommandAnswers>> => ({
    ok: true,
    data: {
      answers: commands.map(({ id }): CommandAnswer =>
        refused.includes(id)
          ? { id, status: 'refused', reason: 'no', message: 'No.' }
          : { id, status: 'accepted' }
      ),
    },
  })

/** An Update that brings what TrainWise holds. */
const update = (
  db: PhoneDatabase,
  availability: Availability | null,
  interruptions: Interruption[]
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        availability,
        interruptions,
        cursor: `cursor-${(made += 1)}`,
        hasMore: false,
      },
    }),
  })

const availabilityShown = (db: PhoneDatabase) =>
  db
    .select({
      hoursPerWeek: schema.availability.hoursPerWeek,
      preferredDays: schema.availability.preferredDays,
      doubleDays: schema.availability.doubleDays,
      gymAccess: schema.availability.gymAccess,
    })
    .from(schema.availability)
    .get()

const timeOffShown = (db: PhoneDatabase) =>
  db.select().from(schema.interruptions).orderBy(schema.interruptions.id).all()

const weekdays: Availability = {
  hoursPerWeek: 6.5,
  preferredDays: [
    { day: 'tuesday', times: ['evening'] },
    { day: 'saturday', times: ['morning', 'midday'] },
  ],
  doubleDays: ['saturday'],
  gymAccess: true,
}

const INJURY = '0193a1b2-0000-7000-8000-00000000000a'
const HOLIDAY = '0193a1b2-0000-7000-8000-00000000000b'

const injury: Interruption = {
  id: INJURY,
  type: 'injury',
  startsOn: '2027-03-02',
  endsOn: null,
  restriction: 'no-running',
  easeBack: false,
  stillPossible: [],
}

const holiday: Interruption = {
  id: HOLIDAY,
  type: 'holiday',
  startsOn: '2027-08-01',
  endsOn: '2027-08-14',
  restriction: null,
  easeBack: false,
  stillPossible: [],
}

describe('setting when the Athlete can train', () => {
  it('shows at once, and replaces what was there', () => {
    const db = openDatabase()

    save(db, 'setAvailability', weekdays)
    save(db, 'setAvailability', { ...weekdays, gymAccess: false })

    expect(availabilityShown(db)).toEqual({ ...weekdays, gymAccess: false })
  })

  it('goes back to what TrainWise holds once refused', async () => {
    const db = openDatabase()
    await update(db, weekdays, [])
    const set = save(db, 'setAvailability', { ...weekdays, hoursPerWeek: 10 })
    const before = availabilityShown(db)

    await sendWaiting({ db, post: refusing([set]) })

    expect(before?.hoursPerWeek).toBe(10)
    expect(availabilityShown(db)).toEqual(weekdays)
  })
})

const sportsShown = (db: PhoneDatabase) =>
  db
    .select({ sports: schema.chosenSports.sports })
    .from(schema.chosenSports)
    .get()?.sports

describe('choosing what the Athlete trains', () => {
  it('shows at once in one order, and never shows a choice TrainWise would refuse', () => {
    const db = openDatabase()

    save(db, 'chooseSports', { sports: ['strength', 'running'] })
    save(db, 'chooseSports', { sports: ['strength'] })

    expect(sportsShown(db)).toEqual(['running', 'strength'])
  })

  it('keeps the Strength Focus when a choice names none, as an older app sends', () => {
    const db = openDatabase()

    save(db, 'chooseSports', {
      sports: ['running', 'strength'],
      strengthFocus: 'full body',
    })
    save(db, 'chooseSports', { sports: ['running', 'cycling', 'strength'] })

    expect(
      db
        .select({ focus: schema.chosenSports.strengthFocus })
        .from(schema.chosenSports)
        .get()?.focus
    ).toBe('full body')
  })

  it('shows what an Update brings once TrainWise confirmed it', async () => {
    const db = openDatabase()

    await runUpdate({
      db,
      fetchPage: async () => ({
        ok: true,
        data: {
          activities: { changed: [], removed: [] },
          chosenSports: { sports: ['cycling'] },
          cursor: `cursor-${(made += 1)}`,
          hasMore: false,
        },
      }),
    })

    expect(sportsShown(db)).toEqual(['cycling'])
  })

  it('goes back to what TrainWise holds once refused', async () => {
    const db = openDatabase()
    await runUpdate({
      db,
      fetchPage: async () => ({
        ok: true,
        data: {
          activities: { changed: [], removed: [] },
          chosenSports: { sports: ['cycling'] },
          cursor: `cursor-${(made += 1)}`,
          hasMore: false,
        },
      }),
    })
    const chosen = save(db, 'chooseSports', { sports: ['running'] })

    await sendWaiting({ db, post: refusing([chosen]) })

    expect(sportsShown(db)).toEqual(['cycling'])
  })
})

describe('time off', () => {
  it('shows at once when added or changed', () => {
    const db = openDatabase()

    save(db, 'addInterruption', injury)
    save(db, 'addInterruption', holiday)
    save(db, 'changeInterruption', { ...injury, restriction: 'no-training' })

    expect(timeOffShown(db)).toEqual([
      { ...injury, restriction: 'no-training' },
      holiday,
    ])
  })

  it('disappears once TrainWise refuses it', async () => {
    const db = openDatabase()
    const add = save(db, 'addInterruption', injury)
    const before = timeOffShown(db)

    await sendWaiting({ db, post: refusing([add]) })

    expect(before).toEqual([injury])
    expect(timeOffShown(db)).toEqual([])
  })

  it('stays until cleared through a change, then keeps the day it ended', () => {
    const db = openDatabase()
    save(db, 'addInterruption', injury)
    save(db, 'changeInterruption', {
      ...injury,
      restriction: 'easy-cycling-only',
    })
    const open = timeOffShown(db)

    save(db, 'endInterruption', { id: INJURY, endsOn: '2027-04-10' })

    expect(open[0]?.endsOn).toBeNull()
    expect(timeOffShown(db)).toEqual([
      { ...injury, restriction: 'easy-cycling-only', endsOn: '2027-04-10' },
    ])
  })

  it('only gets shorter when ended, as TrainWise refuses a later or earlier end', () => {
    const db = openDatabase()
    save(db, 'addInterruption', holiday)

    save(db, 'endInterruption', { id: HOLIDAY, endsOn: '2027-08-20' })
    save(db, 'endInterruption', { id: HOLIDAY, endsOn: '2027-07-31' })
    const unchanged = timeOffShown(db)
    save(db, 'endInterruption', { id: HOLIDAY, endsOn: '2027-08-05' })

    expect(unchanged).toEqual([holiday])
    expect(timeOffShown(db)).toEqual([{ ...holiday, endsOn: '2027-08-05' }])
  })

  it('never shows time off TrainWise would refuse, such as a holiday until cleared', () => {
    const db = openDatabase()

    save(db, 'addInterruption', { ...holiday, endsOn: null })
    save(db, 'addInterruption', { ...injury, endsOn: '2027-03-01' })

    expect(timeOffShown(db)).toEqual([])
  })
})

describe('removing time off', () => {
  it('takes it off the phone at once, and brings it back once TrainWise refuses', async () => {
    const db = openDatabase()
    await update(db, null, [injury, holiday])
    const remove = save(db, 'removeInterruption', { id: HOLIDAY })
    const removed = timeOffShown(db)

    await sendWaiting({ db, post: refusing([remove]) })

    expect(removed).toEqual([injury])
    expect(timeOffShown(db)).toEqual([injury, holiday])
  })

  it('stays gone once an Update no longer brings it', async () => {
    const db = openDatabase()
    await update(db, null, [injury, holiday])
    save(db, 'removeInterruption', { id: HOLIDAY })

    await sendWaiting({ db, post: refusing([]) })
    await update(db, null, [injury])

    expect(timeOffShown(db)).toEqual([injury])
  })
})

describe('easing back in after a busy period', () => {
  const busy: Interruption = {
    ...holiday,
    type: 'busy',
    easeBack: true,
  }

  it('keeps the choice through a change that leaves it out, as TrainWise does', () => {
    const db = openDatabase()
    save(db, 'addInterruption', busy)

    const { easeBack: _, ...withoutIt } = busy
    save(db, 'changeInterruption', { ...withoutIt, endsOn: '2027-08-10' })

    expect(timeOffShown(db)).toEqual([{ ...busy, endsOn: '2027-08-10' }])
  })

  it('is never shown on a holiday, which TrainWise refuses', () => {
    const db = openDatabase()

    save(db, 'addInterruption', { ...holiday, easeBack: true })

    expect(timeOffShown(db)).toEqual([])
  })
})

describe('time off with Sports Still Possible', () => {
  const gear: Interruption = {
    ...holiday,
    type: 'gear',
    stillPossible: ['cycling', 'running'],
  }

  it('keeps each Sport once, in one order, through a change that leaves them out, as TrainWise does', () => {
    const db = openDatabase()
    save(db, 'addInterruption', gear)

    const { stillPossible: _, ...withoutThem } = gear
    save(db, 'changeInterruption', { ...withoutThem, endsOn: '2027-08-10' })

    expect(timeOffShown(db)).toEqual([
      { ...gear, endsOn: '2027-08-10', stillPossible: ['running', 'cycling'] },
    ])
  })

  it('is never shown on an injury, which TrainWise refuses', () => {
    const db = openDatabase()

    save(db, 'addInterruption', {
      ...injury,
      restriction: null,
      stillPossible: ['running'],
    })

    expect(timeOffShown(db)).toEqual([])
  })
})

describe('a phone with nothing on it', () => {
  it('gets back when the Athlete can train and their time off from its first Update', async () => {
    const db = openDatabase()

    await update(db, weekdays, [injury, holiday])

    expect(availabilityShown(db)).toEqual(weekdays)
    expect(timeOffShown(db)).toEqual([injury, holiday])
  })

  it('keeps a waiting change on top of what an Update brings', async () => {
    const db = openDatabase()
    save(db, 'endInterruption', { id: INJURY, endsOn: '2027-03-20' })

    await update(db, weekdays, [injury])

    expect(timeOffShown(db)).toEqual([{ ...injury, endsOn: '2027-03-20' }])
  })
})
