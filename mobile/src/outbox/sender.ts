import type { Command, CommandAnswers } from '@repo/contracts'

import type { ApiResult } from '@/api/client'
import { gotNoAnswer } from '@/api/status'
import type { PhoneDatabase } from '@/update/update'

import { type SendOutcome, sendWaiting } from './outbox'
import type { AnyApplies } from './replay'

type Post = (
  commands: readonly Command[],
  sentAt: Date
) => Promise<ApiResult<CommandAnswers>>

const RETRY_FIRST_MS = 2_000
const RETRY_MOST_MS = 5 * 60_000

// Doubles from 2 seconds to at most 5 minutes, so a phone with no signal does not keep its radio busy.
const retryDelay = (failures: number): number =>
  Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MOST_MS)

const STOPPED = { ok: false, reason: 'signed out' } as const

/** Sends one database's outbox, one send at a time, and retries a failed one later. */
export interface Sender {
  /**
   * Sends the outbox now. Asking while a send runs joins it, so a Command is
   * never in two requests at once.
   */
  readonly sendNow: () => Promise<SendOutcome>
  /** Tries again later, after a delay that grows with each failure in a row. */
  readonly retryLater: () => void
  /** Starts the delay over, once everything a retry would do has worked. */
  readonly caughtUp: () => void
  /**
   * Has a retry run `retry` rather than only send. `retry` must send, and
   * call `retryLater` or `caughtUp` once it knows how the rest went.
   */
  readonly retryWith: (retry: () => void) => void
  /** Stops for good, once the database closes: no timer fires and nothing is sent or stored. */
  readonly stop: () => void
}

export const createSender = ({
  db,
  post,
  applies,
}: {
  readonly db: PhoneDatabase
  readonly post: Post
  readonly applies?: AnyApplies
}): Sender => {
  let running: Promise<SendOutcome> | undefined
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let retry: (() => void) | undefined
  let stopped = false

  // Answers that arrive after the database closes are dropped; TrainWise answers them again next time.
  const postUnlessStopped: Post = async (commands, sentAt) => {
    if (stopped) return STOPPED
    const result = await post(commands, sentAt)
    return stopped ? STOPPED : result
  }

  const retryLater = () => {
    if (stopped) return
    clearTimeout(timer)
    failures += 1
    timer = setTimeout(retry ?? (() => void sendNow()), retryDelay(failures))
  }

  const caughtUp = () => {
    failures = 0
  }

  const sendNow = (): Promise<SendOutcome> => {
    if (stopped) return Promise.resolve(STOPPED)
    // sendWaiting reads the outbox again after each batch, so a change saved meanwhile goes too.
    if (running !== undefined) return running
    clearTimeout(timer)
    running = sendWaiting({ db, post: postUnlessStopped, applies }).then(
      (outcome) => {
        running = undefined
        // Signed out, not configured or rejected waits for the next start instead.
        if (
          !outcome.ok &&
          (gotNoAnswer(outcome.reason) || outcome.reason === 'failed')
        )
          retryLater()
        // With a retry that does more than send, that retry says when it has caught up.
        else if (outcome.ok && retry === undefined) caughtUp()
        return outcome
      },
      (error: unknown) => {
        running = undefined
        throw error
      }
    )
    return running
  }

  return {
    sendNow,
    retryLater,
    caughtUp,
    retryWith: (next) => {
      retry = next
    },
    stop: () => {
      stopped = true
      clearTimeout(timer)
    },
  }
}
