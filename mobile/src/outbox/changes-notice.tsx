import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { outbox } from '@/db/schema'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

import { describeStuck, describeWaiting } from './describe'
import { discardStuck, dismissRefused, readOutbox } from './outbox'

const TABLES = [outbox]

/**
 * The Athlete's changes TrainWise has not accepted yet: how many wait for
 * signal, the first one if it is stuck, and each one it refused, with why,
 * until the Athlete dismisses it.
 */
export function ChangesNotice() {
  const db = useDatabase()
  const { waiting, stuck, refused } = useLiveQuery(readOutbox, TABLES)
  if (waiting === 0 && stuck === null && refused.length === 0) return null
  // While one is stuck, every waiting change is behind it, so its card counts them instead.
  const waitingLine = stuck === null ? describeWaiting(waiting) : undefined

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
