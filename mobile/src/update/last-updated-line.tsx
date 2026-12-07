import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { Text } from '@/ui/text'

import { describeLastUpdated } from './last-updated'

// Described when the row changes, which an Update does each time the app comes to the front.
const readLine = (db: Database) =>
  describeLastUpdated(db.select().from(updateState).get(), new Date())

const TABLES = [updateState]

/**
 * How current a screen's data is, such as "Updated at 09:30"; every screen
 * shows it. After `prefix`, such as today's date, it reads "Monday 7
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
