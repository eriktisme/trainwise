import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import { readOutbox } from '@/outbox/outbox'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'
import { useWaitStage } from '@/ui/use-wait-stage'

import { statusLineOf } from './last-updated'

// Described when either changes: an Update does each time the app comes to the front, and every change the Athlete saves.
const readLine = (db: Database) => {
  const { waiting, stuck } = readOutbox(db)
  // A stuck change has its own card, so the line does not claim to be saving.
  const saving = stuck === null ? waiting : 0
  return { state: db.select().from(updateState).get(), saving }
}

const TABLES = [updateState, outbox]

/**
 * What is wrong with a screen's data or on its way, only when there is
 * something: offline or an Update that failed, in the caution colour, or
 * changes still saving. Every screen that shows the Athlete's data puts it
 * at the top.
 */
export function LastUpdatedLine({
  className,
}: {
  readonly className?: string
}) {
  const { state, saving } = useLiveQuery(readLine, TABLES)
  const status = statusLineOf(state, {
    count: saving,
    stage: useWaitStage(saving > 0),
  })
  if (status === undefined) return null
  return (
    <View className={`flex-row items-start gap-1.5 ${className ?? ''}`}>
      {status.problem ? (
        <Icon
          name="offline"
          size={14}
          line="caption"
          colorClassName="accent-caution"
        />
      ) : null}
      <Text
        testID="last-updated"
        variant="caption"
        tone={status.problem ? 'caution' : 'muted'}
        className="flex-1"
      >
        {status.line}
      </Text>
    </View>
  )
}
