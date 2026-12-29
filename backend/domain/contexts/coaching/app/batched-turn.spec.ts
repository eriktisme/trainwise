import { NotFoundError } from '@anthropic-ai/sdk'
import { describe, expect, it } from 'vitest'

import {
  collectBatched,
  MOST_TRIES,
  openBatched,
  sendBatched,
  SendLost,
  sweepLostSends,
} from './batched-turn'
import { COACH_MODEL, HIGHEST_SPEND_CAP, SPEND_CAP } from '../domain/spend'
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
          // A line cut short, as a broken read would leave it.
          path.includes('unreadable')
            ? '{"custom_id":'
            : JSON.stringify({
                custom_id: batches.get(path.split('/')[4] ?? '')?.customId,
                result: { type: 'succeeded' },
              })
        ),
    }),
  } as unknown as CoachPorts['claude']
  return { claude, left: () => [...batches.keys()] }
}

describe('sweeping the sends whose answer was lost', () => {
  it('deletes the batch a lost send made, and no other, even one made the same minute, still running or unreadable', async () => {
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
      {
        id: 'unreadable',
        madeAt: SENT + 30_000,
        status: 'ended',
        customId: '',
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

    expect(anthropic.left()).toEqual([
      'another stage’s',
      'running',
      'unreadable',
    ])
    expect(lost).toEqual([])
  })
})

const PROGRESS = {
  startedAt: new Date(SENT),
  question: 'Shall I move the long run?',
  messages: [],
  toolCalls: [],
}

// Anthropic's result file of the turn's first call.
const answering =
  (result: object, attempt = 1) =>
  () => ({
    asResponse: async () =>
      new Response(JSON.stringify({ custom_id: `turn-1-${attempt}`, result })),
  })

describe('a reply that stopped part-way', () => {
  it.each([
    { reason: 'refusal', ends: 'declined' },
    { reason: 'max_tokens', ends: 'failed' },
  ])(
    'ends the turn $ends by $reason, keeping none of its words',
    async ({ reason, ends }) => {
      const answers: string[] = []
      const message = {
        model: COACH_MODEL,
        content: [{ type: 'text', text: 'Run through it, and' }],
        stop_reason: reason,
        usage: { input_tokens: 1, output_tokens: 1 },
      }
      const ports = {
        now: () => new Date(SENT),
        claude: {
          get: answering({ type: 'succeeded', message }),
        },
        turns: {
          progress: async () => PROGRESS,
          reply: async () => {},
          spendSince: async () => ({ spentMicros: 0, capMicros: SPEND_CAP }),
          finish: async (_run: unknown, { answer }: { answer: string }) =>
            answers.push(answer),
        },
      } as unknown as CoachPorts

      expect(
        await collectBatched(ports, 'turn', {
          call: 1,
          attempt: 1,
          batchId: 'b',
        })
      ).toMatchObject({ next: ends })
      expect(answers).toEqual([''])
    }
  )
})

describe('a call that gave no reply', () => {
  it.each([
    {
      named: 'errored, invalid_request_error',
      attempt: 1,
      result: {
        type: 'errored',
        error: {
          type: 'error',
          error: { type: 'invalid_request_error', message: 'Bad request' },
        },
      },
    },
    { named: 'expired', attempt: MOST_TRIES, result: { type: 'expired' } },
    // Only erasing the account cancels a running turn's batch.
    { named: undefined, attempt: 1, result: { type: 'canceled' } },
  ])(
    'ends the turn failed, reporting it unless erasing cancelled it: $result.type',
    async ({ named, attempt, result }) => {
      const reported: unknown[] = []
      const ports = {
        claude: {
          get: answering(result, attempt),
        },
        turns: {
          progress: async () => PROGRESS,
          spend: async () => {},
          finish: async () => {},
        },
        failed: (error: unknown) => reported.push(error),
      } as unknown as CoachPorts
      expect(
        await collectBatched(ports, 'turn', { call: 1, attempt, batchId: 'b' })
      ).toEqual({ next: 'failed' })
      expect(reported).toEqual(
        named === undefined
          ? []
          : [
              expect.objectContaining({
                message: expect.stringContaining(named),
              }),
            ]
      )
    }
  )

  it('ends the turn failed, the call counted, when erasing deleted its batch but still waits to erase the Athlete', async () => {
    const ports = {
      claude: {
        get: () => ({
          asResponse: async () => {
            throw new NotFoundError(404, {}, 'Not found', new Headers())
          },
        }),
      },
      batches: { sent: async () => undefined },
      turns: { progress: async () => PROGRESS, finish: async () => {} },
    } as unknown as CoachPorts
    expect(
      await collectBatched(ports, 'turn', { call: 1, attempt: 1, batchId: 'b' })
    ).toEqual({ next: 'failed' })
  })

  it('discards the batch a send made and forgets the send when its record cannot be written, so trying again sends afresh', async () => {
    const left = new Set<string>()
    let recorded = true
    const ports = {
      now: () => new Date(SENT),
      tools: () => [],
      claude: {
        beta: {
          messages: {
            batches: {
              create: async () => {
                left.add('made')
                return { id: 'made' }
              },
              retrieve: async () => ({ processing_status: 'ended' }),
              delete: async (id: string) => left.delete(id),
            },
          },
        },
      },
      batches: {
        sent: async () => undefined,
        sending: async () => {},
        keep: async () => {
          throw new Error('connection reset')
        },
        forget: async () => {
          recorded = false
        },
      },
      turns: {
        progress: async () => PROGRESS,
        spendSince: async () => ({ spentMicros: 0, capMicros: SPEND_CAP }),
        hold: async () => {},
      },
      today: async () => '2026-12-18',
      failed: () => {},
    } as unknown as CoachPorts
    await expect(
      sendBatched(ports, 'turn', { call: 1, attempt: 1 })
    ).rejects.toThrow('connection reset')
    expect([...left]).toEqual([])
    expect(recorded).toBe(false)
  })

  it('ends the turn failed and reports it once a send lost its answer', async () => {
    const reported: unknown[] = []
    const ports = {
      batches: {
        sent: async () => ({ turnId: 'turn', call: 1, attempt: 1, id: null }),
        lose: async () => {},
      },
      turns: {
        progress: async () => PROGRESS,
        finish: async () => {},
      },
      failed: (error: unknown) => reported.push(error),
    } as unknown as CoachPorts
    expect(await sendBatched(ports, 'turn', { call: 1, attempt: 1 })).toEqual({
      outcome: 'failed',
    })
    expect(reported).toEqual([expect.any(SendLost)])
  })
})

describe('a raised Spend Cap', () => {
  // Each step at a month's spend, past 80% of the default cap or at 80% of the raised one; an answer costs 24 micros.
  const stepsAt = async (spentMicros: number) => {
    let alerts = 0
    const message = {
      model: COACH_MODEL,
      content: [{ type: 'tool_use', id: 'c1', name: 'week', input: {} }],
      stop_reason: 'tool_use',
      usage: { input_tokens: 1, output_tokens: 2 },
    }
    const ports = {
      now: () => new Date(SENT),
      today: async () => '2026-12-18',
      tools: () => [],
      claude: {
        beta: {
          messages: { batches: { create: async () => ({ id: 'made' }) } },
        },
        get: answering({ type: 'succeeded', message }),
      },
      batches: {
        sent: async () => undefined,
        sending: async () => {},
        keep: async () => true,
      },
      turns: {
        find: async () => null,
        start: async () => true,
        progress: async () => PROGRESS,
        spendSince: async () => ({
          spentMicros,
          capMicros: HIGHEST_SPEND_CAP,
        }),
        keep: async () => {},
        hold: async () => {},
        reply: async () => {},
        finish: async () => {},
      },
      nearCap: () => (alerts += 1),
    } as unknown as CoachPorts
    const step = { call: 1, attempt: 1 }
    return {
      opened: await openBatched(
        ports,
        { id: 'turn', conversationId: 'c', text: 'Look into it.' },
        new Date(SENT)
      ),
      sent: await sendBatched(ports, 'turn', step),
      next: (await collectBatched(ports, 'turn', { ...step, batchId: 'made' }))
        .next,
      alerts,
    }
  }

  it('lets unasked work go on past 80% of the default, and stops it and tells TrainWise at 80% of its own', async () => {
    expect(await stepsAt(SPEND_CAP * 0.8)).toEqual({
      opened: 'open',
      sent: { batchId: 'made' },
      next: 'tools',
      alerts: 0,
    })
    expect(await stepsAt(HIGHEST_SPEND_CAP * 0.8)).toEqual({
      opened: 'over cap',
      sent: { outcome: 'over cap' },
      next: 'over cap',
      alerts: 1,
    })
  })
})
