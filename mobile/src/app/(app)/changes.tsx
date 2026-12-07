import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { ChangesNotice } from '@/outbox/changes-notice'
import { addCommand } from '@/outbox/outbox'
import { newId, saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/*
 * Saves a change that does nothing, so the outbox can be tried before any
 * screen makes real changes. Development builds only, like the gallery:
 * `(app)/_layout.tsx` guards it with `__DEV__`, and only the local API
 * accepts the noop Command.
 */
export default function TryAChange() {
  const db = useDatabase()
  const save = (outcome: 'accept' | 'refuse') =>
    saveChange(db, (tx) =>
      addCommand(tx, {
        id: newId(),
        name: 'noop',
        payload: { outcome },
        createdAt: new Date(),
      })
    )

  return (
    <Screen title="Try a change" back="Home">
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
      <ChangesNotice />
    </Screen>
  )
}
