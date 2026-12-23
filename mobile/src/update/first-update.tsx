import { type ReactNode, startTransition, useActionState } from 'react'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { ErrorState, LoadingState } from '@/ui/states'

import { updateNow } from './background'

// Rate limited counts as not reached: the next try comes later, and the form need not wait for it.
const readFirstUpdate = (db: Database) => {
  const state = db.select().from(updateState).get()
  if (state?.updatedAt != null) return 'done'
  return state?.failure == null ? 'waiting' : 'failed'
}

const readStored = (db: Database) =>
  db.select().from(updateState).get()?.failure !== 'not stored'

const TABLES = [updateState]

/** Whether the phone has caught up with TrainWise once, is still trying, or could not. */
export const useFirstUpdate = (): 'done' | 'waiting' | 'failed' =>
  useLiveQuery(readFirstUpdate, TABLES)

/**
 * Holds back a form until the phone has caught up with TrainWise once, so a
 * reinstalled phone never offers an empty form over what the Athlete saved
 * before. Offline, they may still fill it in.
 */
export function AfterFirstUpdate({
  what,
  children,
}: {
  /** What is on its way, such as "the time off you saved before". */
  readonly what: string
  readonly children: ReactNode
}) {
  const db = useDatabase()
  const state = useFirstUpdate()
  const stored = useLiveQuery(readStored, TABLES)
  const [skipped, skip] = useActionState(() => true, false)
  const [, retry, retrying] = useActionState(async () => {
    await updateNow(db)
    return null
  }, null)
  if (state === 'done' || skipped) return children
  if (state === 'waiting' || retrying)
    return <LoadingState label={`Checking TrainWise for ${what}`} />
  return (
    <ErrorState
      title={stored ? 'Could not reach TrainWise' : 'Could not update'}
      message={
        stored
          ? `This phone has not yet checked TrainWise for ${what}. Try again, or fill it in now: it is sent once TrainWise can be reached, and replaces anything saved before.`
          : `This phone does not have ${what} yet. Try again, or fill it in now: it replaces anything saved before.`
      }
      onRetry={() => startTransition(retry)}
      action={{
        label: 'Fill it in now',
        onPress: () => startTransition(skip),
      }}
    />
  )
}
