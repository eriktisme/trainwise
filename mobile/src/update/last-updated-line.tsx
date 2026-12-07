import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { Text } from '@/ui/text'

import { describeLastUpdated } from './last-updated'

// Described when the row changes, which an Update does each time the app comes to the front.
const readLine = (db: Database) =>
  describeLastUpdated(db.select().from(updateState).get(), new Date())

const TABLES = [updateState]

/** How current a screen's data is, such as "Updated at 09:30"; every screen shows it. */
export function LastUpdatedLine() {
  const line = useLiveQuery(readLine, TABLES)

  return (
    <Text testID="last-updated" variant="caption">
      {line}
    </Text>
  )
}
