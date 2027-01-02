import { DATA_COPY_END } from '@repo/contracts'

import type { ApiResult } from '@/api/client'
import { gotNoAnswer, type NoAnswer } from '@/api/status'

/** Why no Data Copy was shared; `too many` is a budget spent, which a minute gives back. */
export type NotCopied = NoAnswer | 'too many' | 'failed'

export interface CopyPorts {
  /** Asks TrainWise for the Data Copy and hands over each piece as it arrives. */
  readonly receive: (
    onBytes: (bytes: Uint8Array) => void
  ) => Promise<{ readonly ok: true } | Extract<ApiResult<never>, { ok: false }>>
  /** Adds a piece to the phone's temporary file. */
  readonly write: (bytes: Uint8Array) => void
  /** Settles once the Athlete is done with the share sheet. */
  readonly share: () => Promise<void>
  readonly remove: () => void
}

/**
 * Downloads the Athlete's Data Copy to a temporary file and shares it, only
 * when it is whole. The file is removed whatever happens, since it holds
 * their health data.
 */
export const shareDataCopy = async (
  ports: CopyPorts
): Promise<NotCopied | undefined> => {
  let arrived = 0
  let ending = ''
  try {
    const received = await ports.receive((bytes) => {
      arrived += bytes.length
      ports.write(bytes)
      ending = (
        ending + String.fromCharCode(...bytes.slice(-DATA_COPY_END.length))
      ).slice(-DATA_COPY_END.length)
    })
    if (!received.ok) {
      if (received.reason === 'rate limited') return 'too many'
      // One that broke off part-way had an answer, so it is not said to have had none.
      return gotNoAnswer(received.reason) && arrived === 0
        ? received.reason
        : 'failed'
    }
    if (ending !== DATA_COPY_END) return 'failed'
    await ports.share()
    return undefined
  } catch {
    return 'failed'
  } finally {
    ports.remove()
  }
}
