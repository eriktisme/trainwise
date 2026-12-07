import { Text } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { syncState } from '@/db/schema'

import { describeLastUpdated } from './last-updated'

// Described when the row changes, which fetching does each time the app comes to the front.
const readLine = (db: Database) =>
  describeLastUpdated(db.select().from(syncState).get(), new Date())

const TABLES = [syncState]

/** How current a screen's data is, such as "Updated at 09:30"; every screen shows it. */
export function LastUpdatedLine() {
  const line = useLiveQuery(readLine, TABLES)

  return (
    <Text testID="last-updated" className="font-sans text-sm text-muted">
      {line}
    </Text>
  )
}
