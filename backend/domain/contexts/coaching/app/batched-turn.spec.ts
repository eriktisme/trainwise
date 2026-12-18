import { describe, expect, it } from 'vitest'

import { deleteBatches } from './batched-turn'
import type { CoachPorts } from './ports'

const NOW = Date.parse('2026-12-18T12:00:00Z')

// Anthropic's batches, newest first, as its list answers them.
const anthropicWith = (
  batches: readonly {
    readonly id: string
    readonly madeAt: number
    readonly status: 'in_progress' | 'ended'
  }[]
) =>
  ({
    beta: {
      messages: {
        batches: {
          list: async function* () {
            for (const { id, madeAt, status } of batches)
              yield {
                id,
                created_at: new Date(madeAt).toISOString(),
                processing_status: status,
                request_counts: {
                  processing: status === 'ended' ? 0 : 1,
                  succeeded: status === 'ended' ? 1 : 0,
                  errored: 0,
                  canceled: 0,
                  expired: 0,
                },
              }
          },
        },
      },
    },
  }) as unknown as CoachPorts['claude']

describe('deleting the batches of a send whose answer was lost', () => {
  it('waits on no batch made after the send could have made one, such as another Athlete’s still running', async () => {
    const deleted = await deleteBatches({
      claude: anthropicWith([
        { id: 'msgbatch_other', madeAt: NOW - 60_000, status: 'in_progress' },
        { id: 'msgbatch_older', madeAt: NOW - 7_200_000, status: 'ended' },
      ]),
      batches: {
        sent: async () => undefined,
        sending: async () => {},
        keep: async () => true,
        forget: async () => {},
        of: async () => [
          {
            turnId: 'turn',
            call: 1,
            attempt: 1,
            id: null,
            sentAt: new Date(NOW - 3_600_000),
          },
        ],
      },
      now: () => new Date(NOW),
    })

    expect(deleted).toBe(true)
  })
})
