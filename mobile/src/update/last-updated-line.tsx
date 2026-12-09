import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import { readOutbox } from '@/outbox/outbox'
import { Text } from '@/ui/text'

import { describeLastUpdated } from './last-updated'

// Described when either changes: an Update does each time the app comes to the front, and every change the Athlete saves.
const readLine = (db: Database) => {
  const { waiting, stuck } = readOutbox(db)
  // A stuck change has its own card, so the line does not claim to be saving.
  const saving = stuck === null ? waiting : 0
  return describeLastUpdated(
    db.select().from(updateState).get(),
    new Date(),
    saving
  )
}

const TABLES = [updateState, outbox]

/**
 * How current a screen's data is, such as "Updated at 09:30", or that the
 * Athlete's changes are on their way; every screen shows it. After `prefix`, such as today's date, it reads "Monday 7
 * December · updated at 09:30".
 */
export function LastUpdatedLine({ prefix }: { readonly prefix?: string }) {
  const line = useLiveQuery(readLine, TABLES)

  return (
    <Text testID="last-updated" variant="caption">
      {prefix === undefined
        ? line
        : `${prefix} · ${line.charAt(0).toLowerCase()}${line.slice(1)}`}
    </Text>
  )
}
