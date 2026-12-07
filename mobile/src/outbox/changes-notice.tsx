import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { outbox } from '@/db/schema'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

import { discardStuck, dismissRefused, readOutbox } from './outbox'

const TABLES = [outbox]

const describeWaiting = (waiting: number) =>
  waiting === 1
    ? '1 change waiting to send'
    : `${waiting} changes waiting to send`

/**
 * The Athlete's changes TrainWise has not accepted yet: how many wait for
 * signal, the first one if it is stuck, and each one it refused, with why,
 * until the Athlete dismisses it.
 */
export function ChangesNotice() {
  const db = useDatabase()
  const { waiting, stuck, refused } = useLiveQuery(readOutbox, TABLES)
  if (waiting === 0 && stuck === null && refused.length === 0) return null

  return (
    <View className="gap-3 pt-3">
      {waiting === 0 ? null : (
        <Text testID="changes-waiting" variant="caption">
          {describeWaiting(waiting)}
        </Text>
      )}
      {stuck === null ? null : (
        <ErrorState
          title="A change could not be sent"
          message="TrainWise has not taken this change after several tries, so the changes after it are waiting too."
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
