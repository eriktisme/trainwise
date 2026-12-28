import { View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { ErrorState } from '@/ui/states'

import { ENTITLEMENT_TABLES, readEntitlement } from './entitlement'
import { openInStore } from './manage'
import { stillBilled } from './summary'

/** Says, to someone leaving TrainWise, that the store goes on billing a subscription until it is cancelled there. */
export function StillBilledNote() {
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const billed = stillBilled(held, useToday())
  if (held === undefined || billed === undefined) return null
  return (
    <View testID="still-billed">
      <ErrorState
        title="This does not cancel your subscription"
        message={billed.message}
        action={{
          label: `Cancel in ${billed.store}`,
          onPress: () => openInStore(held.store),
        }}
      />
    </View>
  )
}
