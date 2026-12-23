import {
  CommandAnswers,
  type CommandName,
  type CommandPayload,
} from '@repo/contracts'
import { getRandomBytes } from 'expo-crypto'
import { addNetworkStateListener } from 'expo-network'
import { v7 as uuidv7 } from 'uuid'

import { callApi } from '@/api/client'
import { type Database, onClose } from '@/db/database'
import { refused } from '@/ui/haptics'

import { type SendOutcome, saveCommand } from './outbox'
import { createSender, type Sender } from './sender'

/** A UUIDv7 for a Command or a record the phone makes, from the phone's secure random source. */
export const newId = (): string => uuidv7({ random: getRandomBytes(16) })

const isRefused = ({ status }: { readonly status: string }) =>
  status === 'refused'

const senders = new WeakMap<Database, Sender>()

const senderOf = (db: Database): Sender => {
  let sender = senders.get(db)
  if (sender === undefined) {
    sender = createSender({
      db,
      post: async (commands, sentAt) => {
        const result = await callApi('/v1/commands', CommandAnswers, {
          method: 'POST',
          body: { commands, sentAt: sentAt.toISOString() },
        })
        // The Athlete feels it as the change leaves the screen and ChangesNotice says why.
        if (result.ok && result.data.answers.some(isRefused)) refused()
        return result
      },
    })
    senders.set(db, sender)
    onClose(db, sender.stop)
  }
  return sender
}

/** Sends the outbox now; see `Sender.sendNow`. */
export const sendNow = (db: Database): Promise<SendOutcome> =>
  senderOf(db).sendNow()

/** Tries again later, after a delay that grows with each failure in a row. */
export const retryLater = (db: Database): void => senderOf(db).retryLater()

/** Starts the delay over, once everything a retry would do has worked. */
export const caughtUp = (db: Database): void => senderOf(db).caughtUp()

/**
 * Saves a change on the phone: applies the Command to the phone's own tables
 * and adds it to the outbox, in one transaction, so a screen shows the change
 * at once. Then it sends the outbox, if there is signal, and answers the
 * Command's ID.
 */
export const saveChange = <N extends CommandName>(
  db: Database,
  command: { readonly name: N; readonly payload: CommandPayload<N> }
): string => {
  const id = newId()
  saveCommand(db, { ...command, id, createdAt: new Date() })
  void sendNow(db)
  return id
}

/**
 * Retries a failed send with `retry`, and runs it when the phone gets signal
 * back, until the database closes. `retry` must send the outbox, and
 * call `retryLater` or `caughtUp` once it knows how the rest went.
 */
export const sendInBackground = (db: Database, retry: () => void): void => {
  senderOf(db).retryWith(retry)
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable === true) retry()
  })
  onClose(db, () => network.remove())
}
