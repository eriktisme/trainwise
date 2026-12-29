import * as Sentry from '@sentry/react-native'
import { addDatabaseChangeListener } from 'expo-sqlite'
import { getTableName } from 'drizzle-orm'
import { AppState } from 'react-native'

import { type Database, onClose } from '@/db/database'
import { entitlement } from '@/db/schema'
import { watchTables } from '@/db/table-changes'
import { approveDraft } from '@/plan/approve'

import { awaitAccess } from './await-access'
import { takeDraftToAccept, waitsFor } from './draft-to-accept'
import { hasAccess } from './entitlement'
import { findPurchase } from './find-purchase'
import { checkAgain, forgetAthlete, identified } from './store'

/** The paywall while it is open: the Draft it was opened to accept, if any, and how it closes. */
interface OpenPaywall {
  readonly draftId?: string
  readonly close: () => void
}

let paywall: OpenPaywall | undefined

const accessArrived = (db: Database): void => {
  if (!hasAccess(db, new Date())) return
  const open = paywall
  const draftId = takeDraftToAccept(db, new Date(), open?.draftId)
  if (draftId !== undefined) void approveDraft(db, draftId)
  open?.close()
}

/** Closes the paywall once TrainWise confirms access, for as long as it is open. */
export const whileOpen = (db: Database, open: OpenPaywall): (() => void) => {
  paywall = open
  if (open.draftId !== undefined) waitsFor(db, open.draftId)
  accessArrived(db)
  return () => {
    if (paywall === open) paywall = undefined
  }
}

/**
 * Ties the store to the signed-in Athlete, and accepts the first Season Plan
 * they subscribed for once TrainWise confirms their access, whatever screen
 * is open, until the database closes.
 */
export const followSubscription = (db: Database): void => {
  void identified()
  let open = true
  const look = () => {
    findPurchase(db, {
      isOpen: () => open,
      checkAgain,
      awaitAccess: () => awaitAccess(db),
    }).catch((error: unknown) => {
      if (open) Sentry.captureException(error)
    })
  }
  look()
  // Again each time, since the first look may have had no signal.
  const front = AppState.addEventListener('change', (state) => {
    if (state === 'active') look()
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = watchTables(
    db.$client,
    new Set([getTableName(entitlement)]),
    addDatabaseChangeListener,
    () => {
      // After the Update's transaction, which this reports from within.
      clearTimeout(timer)
      timer = setTimeout(() => accessArrived(db), 0)
    }
  )
  onClose(db, () => {
    open = false
    front.remove()
    clearTimeout(timer)
    stop()
    forgetAthlete()
  })
}
