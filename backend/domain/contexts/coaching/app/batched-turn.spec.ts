import { describe, expect, it } from 'vitest'

import { sweepLostSends } from './batched-turn'
import type { CoachPorts, LostSend } from './ports'

const SENT = Date.parse('2026-12-18T12:00:00Z')

interface Held {
  readonly id: string
  readonly madeAt: number
  readonly status: 'in_progress' | 'ended'
  readonly customId: string
}

// Anthropic's batches of one request each, listed newest first as its API lists them.
const anthropicHolding = (held: Held[]) => {
  const batches = new Map(held.map((batch) => [batch.id, batch]))
  const claude = {
    beta: {
      messages: {
        batches: {
          list: async function* () {
            for (const batch of [...batches.values()].toSorted(
              (a, b) => b.madeAt - a.madeAt
            ))
              yield {
                id: batch.id,
                created_at: new Date(batch.madeAt).toISOString(),
                processing_status: batch.status,
                request_counts: {
                  processing: batch.status === 'ended' ? 0 : 1,
                  succeeded: batch.status === 'ended' ? 1 : 0,
                  errored: 0,
                  canceled: 0,
                  expired: 0,
                },
              }
          },
          delete: async (id: string) => batches.delete(id),
        },
      },
    },
    get: (path: string) => ({
      asResponse: async () =>
        new Response(
          JSON.stringify({
            custom_id: batches.get(path.split('/')[4] ?? '')?.customId,
            result: { type: 'succeeded' },
          })
        ),
    }),
  } as unknown as CoachPorts['claude']
  return { claude, left: () => [...batches.keys()] }
}

describe('sweeping the sends whose answer was lost', () => {
  it('deletes the batch a lost send made, and no other, even one made the same minute or still running', async () => {
    const anthropic = anthropicHolding([
      {
        id: 'ours',
        madeAt: SENT + 5000,
        status: 'ended',
        customId: 'turn-1-1',
      },
      {
        id: 'another stage’s',
        madeAt: SENT + 10_000,
        status: 'ended',
        customId: 'other-1-1',
      },
      {
        id: 'running',
        madeAt: SENT + 20_000,
        status: 'in_progress',
        customId: 'next-1-1',
      },
    ])
    let lost: LostSend[] = [{ customId: 'turn-1-1', sentAt: new Date(SENT) }]

    await sweepLostSends({
      claude: anthropic.claude,
      lostSends: {
        all: async () => lost,
        drop: async (ids) => {
          lost = lost.filter(({ customId }) => !ids.includes(customId))
        },
      },
      now: () => new Date(SENT + 3_600_000),
    })

    expect(anthropic.left()).toEqual(['another stage’s', 'running'])
    expect(lost).toEqual([])
  })
})
