import { eq } from 'drizzle-orm'
import { useLocalSearchParams } from 'expo-router'
import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, coachTurns } from '@/db/schema'
import { formatWeekday } from '@/format/format'
import { type PainAbout, PainSheet } from '@/pain/pain-sheet'
import { CHECK_IN_TABLES, readCheckIn } from '@/readiness/check-in'

const TABLES = [activities]

// One reader for each id, made once outside render, as useLiveQuery asks.
const readers = new Map<string, (db: Database) => string | undefined>()
const readerOf = (id: string) => {
  const known = readers.get(id)
  if (known !== undefined) return known
  const read = (db: Database) => {
    const row = db
      .select({ name: activities.name, startedAt: activities.startedAt })
      .from(activities)
      .where(eq(activities.id, id))
      .get()
    return row && `From ${formatWeekday(row.startedAt)}'s ${row.name}`
  }
  readers.set(id, read)
  return read
}
const nothing = () => undefined

// Only the day of the Check-in the phone holds, so a link with any other never reaches the outbox.
const aboutOf = (
  activity: string | undefined,
  words: string | undefined,
  checkIn: string | undefined,
  held: string | undefined
): PainAbout | undefined => {
  if (activity !== undefined)
    return words === undefined ? undefined : { activityId: activity, words }
  if (checkIn !== undefined && checkIn === held)
    return { checkInDay: checkIn, words: 'From today’s Check-in' }
  return undefined
}

const readCheckInDay = (db: Database) => readCheckIn(db)?.day

const TURN_TABLES = [coachTurns]
// One reader for each turn, made once outside render, as useLiveQuery asks.
const turnReaders = new Map<string, (db: Database) => TurnDrafts | undefined>()
type TurnDrafts = Pick<typeof coachTurns.$inferSelect, 'painDrafts'>
const turnReaderOf = (id: string) => {
  const known = turnReaders.get(id)
  if (known !== undefined) return known
  const read = (db: Database) =>
    db
      .select({ painDrafts: coachTurns.painDrafts })
      .from(coachTurns)
      .where(eq(coachTurns.id, id))
      .get()
  turnReaders.set(id, read)
  return read
}

/** Something hurts, a sheet over Home, a Workout, an Activity whose question was answered "it hurt", or a Check-in whose soreness hurts. */
export default function PainScreen() {
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const { from, activity, checkIn, turn, draft } = useLocalSearchParams<{
    /** The screen it was opened over, such as Home, for the link back from a Proposal. */
    from?: string
    /** The Activity whose question this answers. */
    activity?: string
    /** The day of the Check-in whose soreness this answers. */
    checkIn?: string
    /** The Coach turn, and the ID of the Pain Report it drafted, whose answers this starts from. */
    turn?: string
    draft?: string
  }>()
  const drafts = useLiveQuery(
    turn === undefined ? nothing : turnReaderOf(turn),
    TURN_TABLES
  )
  const drafted = drafts?.painDrafts.find(({ id }) => id === draft)
  const words = useLiveQuery(
    activity === undefined ? nothing : readerOf(activity),
    TABLES
  )
  const checkInDay = useLiveQuery(readCheckInDay, CHECK_IN_TABLES)
  return (
    // It stops at the status bar and scrolls, clipped to the sheet's rounded top, which the sheet leaves unclipped.
    <ScrollView
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="bg-sheet px-4 pt-6 pb-8"
    >
      <PainSheet
        from={from ?? 'Home'}
        about={aboutOf(activity, words, checkIn, checkInDay)}
        drafted={
          turn === undefined || drafted === undefined
            ? undefined
            : { turnId: turn, draft: drafted }
        }
      />
    </ScrollView>
  )
}
