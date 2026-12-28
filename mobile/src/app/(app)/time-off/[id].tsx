import { router, useLocalSearchParams } from 'expo-router'
import { Alert, View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { confirmSaved } from '@/ui/saved'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { saveChange } from '@/outbox/send'
import { readOneTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { canEndToday, draftOf, interruptionOf } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { TimeOffForm } from '@/time-off/time-off-form'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

/** One piece of time off, to change, or to end today once it has started. */
export default function ChangeTimeOffScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const db = useDatabase()
  const timeOff = useLiveQuery(readOneTimeOff(id), TIME_OFF_TABLES)
  const today = useToday()

  if (timeOff === undefined)
    return (
      <Screen title="Change time off" back="Time off">
        <EmptyState
          title="This time off is not here"
          message="TrainWise did not save it, or it has not reached this phone yet."
          action={{ label: 'Back to time off', onPress: () => router.back() }}
        />
      </Screen>
    )

  const untilCleared = timeOff.endsOn === null
  const confirmRemove = () =>
    Alert.alert(
      'Remove this time off?',
      'Your plan forgets it was ever there. To keep it in your history because it happened, end it instead.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            // Back first, so this screen never shows its "not here" state on the way out.
            router.back()
            saveChange(db, {
              name: 'removeInterruption',
              payload: { id: timeOff.id },
            })
          },
        },
      ]
    )
  return (
    <Screen title="Change time off" back="Time off">
      {canEndToday(timeOff, today) ? (
        <Card>
          <View className="gap-1">
            <Text className="font-semibold">
              {untilCleared ? 'Been cleared?' : 'Back early?'}
            </Text>
            <Text variant="caption">
              Ending it today keeps it in your history, so your plan knows
              training was limited.
            </Text>
          </View>
          <Button
            testID="end-time-off"
            label={untilCleared ? "I've been cleared today" : 'End it today'}
            variant="outline"
            onPress={() =>
              startChange(db, (write) => {
                write({
                  name: 'endInterruption',
                  payload: { id: timeOff.id, endsOn: today },
                })
                confirmSaved()
                router.back()
              })
            }
          />
        </Card>
      ) : null}
      <TimeOffForm
        key={timeOff.id}
        initial={draftOf(timeOff)}
        saveLabel="Save changes"
        onSave={(draft) =>
          startChange(db, (write) => {
            write({
              name: 'changeInterruption',
              payload: interruptionOf(timeOff.id, draft),
            })
            confirmSaved()
            router.back()
          })
        }
      />
      <Button
        testID="remove-time-off"
        label="Remove time off"
        variant="outline"
        onPress={confirmRemove}
      />
    </Screen>
  )
}
