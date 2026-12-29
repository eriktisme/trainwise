import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import type { Database } from '@/db/database'
import { problemOf } from '@/update/last-updated'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'
import { UPDATE_TABLES } from '@/update/state'

import { describeStuck, describeWaiting } from './describe'
import {
  discardStuck,
  dismissRefused,
  OUTBOX_TABLES,
  readOutbox,
} from './outbox'

const readProblem = (db: Database) =>
  problemOf(db.select().from(updateState).get())

/**
 * The Athlete's changes TrainWise has not accepted yet: how many wait to be
 * sent, the first one if it is stuck, and each one it refused, with why,
 * until the Athlete dismisses it.
 */
export function ChangesNotice() {
  const db = useDatabase()
  const { waiting, stuck, refused } = useLiveQuery(readOutbox, OUTBOX_TABLES)
  const problem = useLiveQuery(readProblem, UPDATE_TABLES)
  // While one is stuck, every waiting change is behind it, so its card counts them instead.
  // While TrainWise answers, the line above says they are saving, so this only speaks once they cannot go.
  const waitingLine =
    stuck === null && problem !== undefined
      ? describeWaiting(waiting)
      : undefined
  if (waitingLine === undefined && stuck === null && refused.length === 0)
    return null

  return (
    <View className="gap-3 pt-3">
      {waitingLine === undefined ? null : (
        <Text testID="changes-waiting" variant="caption">
          {waitingLine}
        </Text>
      )}
      {stuck === null ? null : (
        <ErrorState
          title="A change could not be sent"
          message={describeStuck(waiting)}
          action={{ label: 'Discard', onPress: () => discardStuck(db, stuck) }}
        />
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
