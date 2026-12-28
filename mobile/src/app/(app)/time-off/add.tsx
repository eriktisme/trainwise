import { router, useLocalSearchParams } from 'expo-router'
import { eq } from 'drizzle-orm'

import { startChange } from '@/subscription/start-change'
import { addDraftedTimeOff } from '@/coach/add-time-off'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { coachTurns } from '@/db/schema'
import { newId } from '@/outbox/send'
import { draftOf, interruptionOf, newDraft } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { TimeOffForm } from '@/time-off/time-off-form'
import { confirmSaved } from '@/ui/saved'
import { Screen } from '@/ui/screen'

// The time off the Coach drafted in a turn, which Change opens here to add as the Athlete changes it.
const readDrafted = (db: Database, turnId: string, draftId: string) =>
  db
    .select({ drafts: coachTurns.timeOffDrafts })
    .from(coachTurns)
    .where(eq(coachTurns.id, turnId))
    .get()
    ?.drafts.find(({ id }) => id === draftId)

export default function AddTimeOffScreen() {
  const { from, turn, draft } = useLocalSearchParams<{
    /** The screen this one was opened from, named in the link back. */
    from?: string
    /** With `draft`, the Coach's turn whose drafted time off this starts from. */
    turn?: string
    draft?: string
  }>()
  const db = useDatabase()
  const today = useToday()
  const drafted =
    turn === undefined || draft === undefined
      ? undefined
      : readDrafted(db, turn, draft)
  return (
    <Screen title="Add time off" back={from ?? 'Time off'}>
      <TimeOffForm
        initial={drafted === undefined ? newDraft(today) : draftOf(drafted)}
        saveLabel="Add to my plan"
        onSave={(changed) =>
          startChange(db, (write) => {
            if (drafted === undefined || turn === undefined)
              write({
                name: 'addInterruption',
                payload: interruptionOf(newId(), changed),
              })
            // Under the draft's ID, so the card in the Coach says it was added and waits for the new Draft.
            else
              void addDraftedTimeOff(
                db,
                write,
                turn,
                interruptionOf(drafted.id, changed)
              )
            confirmSaved()
            router.back()
          })
        }
      />
    </Screen>
  )
}
