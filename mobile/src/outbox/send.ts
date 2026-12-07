import { CommandAnswers } from '@repo/contracts'
import { getRandomBytes } from 'expo-crypto'
import { addNetworkStateListener } from 'expo-network'
import { AppState } from 'react-native'
import { v7 as uuidv7 } from 'uuid'

import { callApi } from '@/api/client'
import { type Database, onDelete } from '@/db/database'

import { type SendOutcome, sendWaiting } from './outbox'

/** A UUIDv7 for a Command or a record the phone makes, from the phone's secure random source. */
export const newId = (): string => uuidv7({ random: getRandomBytes(16) })

interface Sender {
  running?: Promise<SendOutcome>
  // A change saved while a send runs goes in another round straight after it.
  again: boolean
  failures: number
  retry?: ReturnType<typeof setTimeout>
}

const senders = new WeakMap<Database, Sender>()

const senderOf = (db: Database): Sender => {
  let sender = senders.get(db)
  if (sender === undefined) {
    sender = { again: false, failures: 0 }
    senders.set(db, sender)
  }
  return sender
}

const RETRY_FIRST_MS = 2_000
const RETRY_MOST_MS = 5 * 60_000

// Doubles from 2 seconds to at most 5 minutes, so a phone with no signal does not keep its radio busy.
const retryDelay = (failures: number): number =>
  Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MOST_MS)

const post = (db: Database) =>
  sendWaiting({
    db,
    post: (commands) =>
      callApi('/v1/commands', CommandAnswers, {
        method: 'POST',
        body: { commands },
      }),
  })

/**
 * Sends the outbox now. Only one send runs per database, so a Command is
 * never in two requests at once; asking while one runs sends again after it.
 */
export const sendNow = (db: Database): Promise<SendOutcome> => {
  const sender = senderOf(db)
  if (sender.running !== undefined) {
    sender.again = true
    return sender.running
  }
  clearTimeout(sender.retry)
  const run = async (): Promise<SendOutcome> => {
    for (;;) {
      sender.again = false
      const outcome = await post(db)
      if (!outcome.ok || !sender.again) return outcome
    }
  }
  sender.running = run().then(
    (outcome) => {
      sender.running = undefined
      if (outcome.ok) sender.failures = 0
      // Signed out or not configured waits for the next start instead.
      else if (outcome.reason === 'offline' || outcome.reason === 'failed') {
        sender.failures += 1
        sender.retry = setTimeout(
          () => void sendNow(db),
          retryDelay(sender.failures)
        )
      }
      return outcome
    },
    (error: unknown) => {
      sender.running = undefined
      throw error
    }
  )
  return sender.running
}

/**
 * Saves a change on the phone: `write` changes the phone's own tables and
 * adds the Command with `addCommand`, in one transaction, so a screen shows
 * the change at once. Then it sends the outbox, if there is signal.
 */
export const saveChange = (
  db: Database,
  write: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => void
): void => {
  db.transaction(write)
  void sendNow(db)
}

/** Sends now, and each time the app comes to the front or the phone gets signal, until the database is deleted. */
export const sendInBackground = (db: Database): void => {
  void sendNow(db)
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void sendNow(db)
  })
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable === true) void sendNow(db)
  })
  onDelete(db, () => {
    appState.remove()
    network.remove()
    clearTimeout(senderOf(db).retry)
  })
}
