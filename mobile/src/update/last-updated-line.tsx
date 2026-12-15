import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import { readOutbox } from '@/outbox/outbox'
import { Text } from '@/ui/text'

import { describeLastUpdated, problemOf } from './last-updated'

// Described when either changes: an Update does each time the app comes to the front, and every change the Athlete saves.
const readLine = (db: Database) => {
  const { waiting, stuck } = readOutbox(db)
  // A stuck change has its own card, so the line does not claim to be saving.
  const saving = stuck === null ? waiting : 0
  const state = db.select().from(updateState).get()
  return {
    line: describeLastUpdated(state, new Date(), saving),
    // Only when the time it was updated is all the line says.
    plain: problemOf(state) === undefined && saving === 0,
  }
}

const TABLES = [updateState, outbox]

/**
 * How current a screen's data is, such as "Updated at 09:30", or that the
 * Athlete's changes are on their way. Home, the Plan and most other screens
 * show it; after `prefix`, such as today's date, it reads "Monday 7 December
 * · updated at 09:30".
 */
export function LastUpdatedLine({ prefix }: { readonly prefix?: string }) {
  const { line } = useLiveQuery(readLine, TABLES)

  return (
    <Text testID="last-updated" variant="caption">
      {prefix === undefined
        ? line
        : `${prefix} · ${line.charAt(0).toLowerCase()}${line.slice(1)}`}
    </Text>
  )
}

/**
 * The same line, only while it says more than when the phone last updated,
 * such as "Offline · updated at 09:30" or "Saving 1 change…", for a screen
 * that already shows a time of its own, as Readiness does.
 */
export function UpdateProblemLine() {
  const { line, plain } = useLiveQuery(readLine, TABLES)
  if (plain) return null
  return (
    <Text testID="last-updated" variant="caption">
      {line}
    </Text>
  )
}
