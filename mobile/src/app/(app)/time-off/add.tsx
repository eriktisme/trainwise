import { router, useLocalSearchParams } from 'expo-router'

import { confirmSaved } from '@/ui/saved'
import { useDatabase } from '@/db/context'
import { newId, saveChange } from '@/outbox/send'
import { interruptionOf, newDraft } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { TimeOffForm } from '@/time-off/time-off-form'
import { Screen } from '@/ui/screen'

export default function AddTimeOffScreen() {
  const { from } = useLocalSearchParams<{
    /** The screen this one was opened from, named in the link back. */
    from?: string
  }>()
  const db = useDatabase()
  const today = useToday()
  return (
    <Screen title="Add time off" back={from ?? 'Time off'}>
      <TimeOffForm
        initial={newDraft(today)}
        saveLabel="Add to my plan"
        onSave={(draft) => {
          saveChange(db, {
            name: 'addInterruption',
            payload: interruptionOf(newId(), draft),
          })
          confirmSaved()
          router.back()
        }}
      />
    </Screen>
  )
}
