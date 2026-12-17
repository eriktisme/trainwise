import { router } from 'expo-router'

import { confirmSaved } from '@/ui/saved'
import { useDatabase } from '@/db/context'
import { newId, saveChange } from '@/outbox/send'
import { interruptionOf, newDraft } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { TimeOffForm } from '@/time-off/time-off-form'
import { Screen } from '@/ui/screen'

export default function AddTimeOffScreen() {
  const db = useDatabase()
  const today = useToday()
  return (
    <Screen title="Add time off" back="Time off">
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
