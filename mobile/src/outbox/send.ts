import { CommandAnswers } from '@repo/contracts'
import { getRandomBytes } from 'expo-crypto'
import { addNetworkStateListener } from 'expo-network'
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
  // What a retry runs; an Update, once the app has started, so the screens catch up too.
  retryWith?: () => void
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

const retriable = (outcome: SendOutcome): boolean =>
  // Signed out or not configured waits for the next start instead.
  !outcome.ok && (outcome.reason === 'offline' || outcome.reason === 'failed')

/** Tries again later, after a delay that grows with each failure in a row. */
export const retryLater = (db: Database): void => {
  const sender = senderOf(db)
  clearTimeout(sender.retry)
  sender.failures += 1
  sender.retry = setTimeout(
    sender.retryWith ?? (() => void sendNow(db)),
    retryDelay(sender.failures)
  )
}

/** Starts the delay over, once everything a retry would do has worked. */
export const caughtUp = (db: Database): void => {
  senderOf(db).failures = 0
}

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
      if (retriable(outcome)) retryLater(db)
      // With a retry that does more than send, that retry says when it has caught up.
      else if (outcome.ok && sender.retryWith === undefined) caughtUp(db)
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

/**
 * Retries a failed send with `retry`, and runs it when the phone gets signal
 * back, until the database is deleted. `retry` must send the outbox, and
 * call `retryLater` or `caughtUp` once it knows how the rest went.
 */
export const sendInBackground = (db: Database, retry: () => void): void => {
  senderOf(db).retryWith = retry
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable === true) retry()
  })
  onDelete(db, () => {
    network.remove()
    clearTimeout(senderOf(db).retry)
  })
}
