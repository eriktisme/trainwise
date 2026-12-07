import { asc, count, eq } from 'drizzle-orm'
import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { outbox } from '@/db/schema'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

import { dismissRefused } from './outbox'

const readOutbox = (db: Database) => ({
  waiting:
    db
      .select({ count: count() })
      .from(outbox)
      .where(eq(outbox.status, 'waiting'))
      .get()?.count ?? 0,
  refused: db
    .select({ id: outbox.id, message: outbox.message })
    .from(outbox)
    .where(eq(outbox.status, 'refused'))
    .orderBy(asc(outbox.position))
    .all(),
})

const TABLES = [outbox]

const describeWaiting = (waiting: number) =>
  waiting === 1
    ? '1 change waiting to send'
    : `${waiting} changes waiting to send`

/**
 * The Athlete's changes TrainWise has not accepted yet: how many wait for
 * signal, and each one it refused, with why, until the Athlete dismisses it.
 */
export function ChangesNotice() {
  const db = useDatabase()
  const { waiting, refused } = useLiveQuery(readOutbox, TABLES)
  if (waiting === 0 && refused.length === 0) return null

  return (
    <View className="gap-3 pt-3">
      {waiting === 0 ? null : (
        <Text testID="changes-waiting" variant="caption">
          {describeWaiting(waiting)}
        </Text>
      )}
      {refused.map((change) => (
        <ErrorState
          key={change.id}
          title="A change was not saved"
          message={change.message ?? 'TrainWise could not accept this change.'}
          action={{
            label: 'Dismiss',
            onPress: () => dismissRefused(db, change.id),
          }}
        />
      ))}
    </View>
  )
}
