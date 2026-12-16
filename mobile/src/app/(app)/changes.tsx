import { router } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { ChangesNotice } from '@/outbox/changes-notice'
import { newId, saveChange } from '@/outbox/send'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/*
 * Saves a change that does nothing, so the outbox can be tried before any
 * screen makes real changes. Development builds only, like the gallery:
 * `src/providers/connected-stack.tsx` guards it with `__DEV__`, and only the
 * local API accepts the noop, draftTestProposal and planTestWorkoutToday
 * Commands.
 */
export default function TryAChange() {
  const db = useDatabase()
  const save = (outcome: 'accept' | 'refuse') =>
    saveChange(db, { name: 'noop', payload: { outcome } })

  return (
    <Screen title="Try a change">
      {/* Opened by a link over whichever tab was open, so going back alone may land elsewhere than Home. */}
      <View className="-mt-3 self-start">
        <Button
          variant="plain"
          label="Back to Home"
          onPress={() => router.dismissTo('/')}
        />
      </View>
      <Text>
        Each button saves a change on this phone at once, and sends it when
        there is signal.
      </Text>
      <View className="gap-3">
        <Button label="Save a change" onPress={() => save('accept')} />
        <Button
          label="Save a change TrainWise refuses"
          onPress={() => save('refuse')}
          variant="outline"
        />
      </View>
      <Button
        label="Propose a change to my plan"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId() },
          })
          // An Update sends first, then brings the Proposal TrainWise drafted.
          return updateNow(db)
        }}
      />
      <Button
        testID="propose-test-exercises"
        label="Propose new exercises for a strength session"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId(), exercises: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="plan-test-workout-today"
        label="Plan a run or ride today"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'planTestWorkoutToday',
            payload: { id: newId() },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="plan-test-hard-workout-today"
        label="Plan a hard or long run or ride today"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'planTestWorkoutToday',
            payload: { id: newId(), hardOrLong: true },
          })
          return updateNow(db)
        }}
      />
      <ChangesNotice />
    </Screen>
  )
}
