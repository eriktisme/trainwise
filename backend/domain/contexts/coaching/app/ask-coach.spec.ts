import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { CoachEvent } from '@repo/contracts'
import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { utcDayOf } from '@/domain/platform/time-zone'

import { claudeClient } from '../index'
import { KEPT_TOOL_CHARS } from '../domain/history'
import { MAX_CALLS } from '../domain/instructions'
import { HIGHEST_SPEND_CAP, SPEND_CAP, UnpricedModel } from '../domain/spend'
import {
  askCoach,
  CALL_TIMEOUT_MS,
  MAX_TOKENS,
  TURN_DEADLINE_MS,
} from './ask-coach'
import type { Answered, CoachPorts, CoachTurns, Turn } from './ports'

const fakeClaude = new Hono()
addFakeClaude(fakeClaude)

const NOW = new Date('2026-12-09T08:00:00Z')

const call = (...names: string[]) =>
  `call ${JSON.stringify(names.map((name) => ({ name, input: {} })))}`

// `hangs` names a read or write that never answers, as a stuck database connection would; `dropsBetas` is a gateway that strips beta headers.
const coach = ({
  spent = 0,
  hangs,
  dropsBetas = false,
}: {
  spent?: number
  hangs?: 'history' | 'finish' | 'drafting'
  dropsBetas?: boolean
} = {}) => {
  const hang = () => new Promise<never>(() => {})
  // How many holds were written, so a test can look while a call runs.
  let holds = 0
  const waiting: { count: number; resolve: () => void }[] = []
  const holding = () => {
    holds += 1
    for (const each of waiting) if (holds >= each.count) each.resolve()
  }
  const heldTimes = (count: number) =>
    new Promise<void>((resolve) =>
      holds >= count ? resolve() : waiting.push({ count, resolve })
    )
  // A draft held until the test lets it finish, as a slow write would be.
  let drafting = false
  let draft = () => {}
  const drafted = new Promise<void>((resolve) => (draft = resolve))
  // What messages answered alongside this one spend meanwhile.
  let elsewhere = 0
  // The raised Spend Cap of each month that has one, by its first day.
  const caps = new Map<string, number>()
  let now = NOW
  const kept = new Map<
    string,
    Turn &
      Partial<Pick<Answered, 'messages' | 'toolCalls'>> & {
        cost: number
        held: number
        stopped?: true
      }
  >()
  const requests: {
    model?: string
    messages: { role: string; content: unknown }[]
    context_management?: { edits: { keep: { value: number } }[] }
    beta: string | null
  }[] = []
  const turns: CoachTurns = {
    find: async (id) => kept.get(id) ?? null,
    progress: async () => null,
    keep: async () => {},
    reply: async () => {},
    history: async (conversationId) =>
      hangs === 'history'
        ? hang()
        : [...kept.values()]
            .filter(
              (turn) =>
                turn.conversationId === conversationId && turn.outcome !== null
            )
            .map((turn) => ({
              startedAt: turn.startedAt,
              messages: turn.messages ?? [],
            })),
    spendSince: async (monthStart) => ({
      spentMicros:
        spent +
        elsewhere +
        [...kept.values()].reduce(
          (sum, turn) => sum + turn.cost + turn.held,
          0
        ),
      capMicros: caps.get(utcDayOf(monthStart)) ?? SPEND_CAP,
    }),
    start: async (turn, staleBefore) => {
      const held = kept.get(turn.id)
      if (
        held !== undefined &&
        !(held.outcome === null && held.startedAt < staleBefore)
      )
        return false
      kept.set(turn.id, {
        ...turn,
        answer: '',
        outcome: null,
        askedAt: held?.askedAt ?? NOW,
        cost: (held?.cost ?? 0) + (held?.held ?? 0),
        held: 0,
      })
      return true
    },
    hold: async (id, micros) => {
      const turn = kept.get(id)
      if (turn?.stopped) return false
      if (turn !== undefined) kept.set(id, { ...turn, held: micros })
      holding()
      return true
    },
    stop: async (id) => {
      const turn = kept.get(id)
      if (turn?.outcome !== null) return false
      kept.set(id, { ...turn, stopped: true })
      return true
    },
    spend: async (id, micros) => {
      const turn = kept.get(id)
      if (turn !== undefined)
        kept.set(id, { ...turn, cost: turn.cost + micros, held: 0 })
    },
    finish: async ({ id, startedAt }, answered) => {
      if (hangs === 'finish') await hang()
      const turn = kept.get(id)
      if (turn?.stopped && answered.outcome === 'answered') return false
      if (turn?.outcome === null && turn.startedAt === startedAt)
        kept.set(id, { ...turn, ...answered })
      return true
    },
  }
  const clearingRefused = vi.fn()
  const claude = claudeClient(
    { url: 'http://gateway.test/anthropic', gatewayToken: FAKE_GATEWAY_TOKEN },
    async (url, init) => {
      const headers = new Headers(init?.headers)
      if (dropsBetas) headers.delete('anthropic-beta')
      requests.push({
        ...JSON.parse(init?.body as string),
        beta: headers.get('anthropic-beta'),
      })
      return fakeClaude.request(
        (url as string).replace('http://gateway.test', ''),
        { ...init, headers }
      )
    },
    clearingRefused
  )
  const nearCap = vi.fn()
  const failed = vi.fn()
  const rejected = vi.fn()
  const used = vi.fn()
  const ports: CoachPorts = {
    turns,
    batches: {
      sent: async () => undefined,
      sending: async () => {},
      keep: async () => true,
      forget: async () => {},
      lose: async () => {},
      of: async () => [],
    },
    claude,
    tools: () => [
      betaZodTool({
        name: 'week',
        description: 'The Week.',
        inputSchema: z.object({}),
        run: async () => '{"reasons":[{"code":"long-day"}]}',
      }),
      betaZodTool({
        name: 'long',
        description: 'Answers at length.',
        inputSchema: z.object({}),
        run: async () => 'x'.repeat(KEPT_TOOL_CHARS / 2),
      }),
      betaZodTool({
        name: 'propose_workout_option',
        description: 'Drafts a Proposal.',
        inputSchema: z.object({}),
        run: async () => {
          drafting = true
          if (hangs === 'drafting') await drafted
          return '{"drafted":true,"proposalId":"drafted-proposal"}'
        },
      }),
      betaZodTool({
        name: 'days',
        description: 'Takes a day.',
        inputSchema: z.object({ from: z.iso.date() }),
        run: async () => '[]',
      }),
      betaZodTool({
        name: 'broken',
        description: 'Breaks on TrainWise’s side.',
        inputSchema: z.object({}),
        run: async () => {
          throw new Error('relation "training.secret" does not exist')
        },
      }),
      betaZodTool({
        name: 'spend_elsewhere',
        description: 'Another message spends the rest of the cap meanwhile.',
        inputSchema: z.object({}),
        run: async () => {
          elsewhere = SPEND_CAP
          return '{}'
        },
      }),
      betaZodTool({
        name: 'stopped_meanwhile',
        description: 'The Athlete stops every turn meanwhile.',
        inputSchema: z.object({}),
        run: async () => {
          for (const id of kept.keys()) await turns.stop(id)
          return '{}'
        },
      }),
      betaZodTool({
        name: 'raise_cap',
        description: 'The owner raises the Spend Cap meanwhile.',
        inputSchema: z.object({}),
        run: async () => {
          caps.set('2026-12-01', HIGHEST_SPEND_CAP)
          return '{}'
        },
      }),
    ],
    today: async () => '2026-12-09',
    now: () => now,
    nearCap,
    rejected,
    used,
    failed,
  }
  const ask = async (
    text: string,
    id: string = crypto.randomUUID(),
    unasked: { readonly activityId?: string } = {}
  ) => {
    const events: CoachEvent[] = []
    const outcome = await askCoach(
      ports,
      { id, conversationId: 'conversation', text, ...unasked },
      (event) => events.push(event)
    )
    return { outcome, events, turn: kept.get(id) }
  }
  // A turn another request began answering `minutesAgo`, and has not finished.
  const inFlight = (id: string, minutesAgo: number) =>
    kept.set(id, {
      id,
      conversationId: 'conversation',
      question: 'Why is Tuesday easy?',
      answer: '',
      outcome: null,
      askedAt: NOW,
      startedAt: new Date(NOW.getTime() - minutesAgo * 60_000),
      cost: 0,
      held: 0,
    })
  return {
    ask,
    requests,
    heldTimes,
    stop: turns.stop,
    spentSince: async () => (await turns.spendSince(NOW)).spentMicros,
    raiseTo: (capMicros: number) => caps.set('2026-12-01', capMicros),
    clearingRefused,
    nearCap,
    rejected,
    used,
    failed,
    inFlight,
    draft,
    drafting: () => drafting,
    later: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000)
    },
  }
}

const textOf = (events: CoachEvent[]) =>
  events
    .flatMap((event) => (event.type === 'text' ? [event.text] : []))
    .join('')

afterEach(() => {
  vi.useRealTimers()
})

describe('asking the Coach', () => {
  it('answers from what its tool returned, and keeps the turn with the tool it called', async () => {
    const { ask } = coach()

    const { outcome, events, turn } = await ask(call('week'))

    expect(outcome).toBe('answered')
    expect(textOf(events)).toContain('long-day')
    expect(events).toContainEqual({ type: 'tool', name: 'week' })
    expect(turn?.toolCalls).toMatchObject([{ name: 'week' }])
    expect(turn?.messages?.map(({ role }) => role)).toEqual([
      'user',
      'system',
      'assistant',
      'user',
      'assistant',
    ])
  })

  it('answers only with what it wrote after its last tool call, keeping what it wrote before one in the history', async () => {
    const { ask } = coach()

    const { events, turn } = await ask(
      `call ${JSON.stringify([
        {
          name: 'week',
          input: {},
          before: "Sunday breaks no rules, so I'll draft it.",
        },
        { name: 'say', input: "I've set up the change." },
      ])}`
    )

    expect(turn?.answer).toBe(
      `{"reasons":[{"code":"long-day"}]}\nI've set up the change.`
    )
    expect(textOf(events)).toBe(turn?.answer)
    expect(JSON.stringify(turn?.messages)).toContain(
      "Sunday breaks no rules, so I'll draft it."
    )
  })

  it('answers with what it last wrote before a tool call when it writes nothing after its last one', async () => {
    const { ask } = coach()

    const { outcome, events, turn } = await ask(
      `call ${JSON.stringify([
        {
          name: 'week',
          input: {},
          before: "Sunday breaks no rules, so I'll draft it.",
        },
        { name: 'reply', input: '' },
      ])}`
    )

    expect(outcome).toBe('answered')
    expect(turn?.answer).toBe("Sunday breaks no rules, so I'll draft it.")
    expect(textOf(events)).toBe(turn?.answer)
  })

  it('fails, rather than answering with nothing, when it writes nothing at all', async () => {
    const { ask } = coach()

    const { outcome, events } = await ask(
      `call ${JSON.stringify([
        { name: 'week', input: {} },
        { name: 'reply', input: '' },
      ])}`
    )

    expect(outcome).toBe('failed')
    expect(textOf(events)).toBe('')
  })

  it('sends an earlier turn back unchanged, before the new message and its note of the spend left', async () => {
    const { ask, requests } = coach({ spent: SPEND_CAP - 2_500_000 })
    const first = await ask(call('week'))

    await ask('And tomorrow?')

    const sent = requests.at(-1)?.messages ?? []
    expect(sent.slice(0, 5)).toEqual(first.turn?.messages)
    expect(sent.at(-1)).toMatchObject({ role: 'system' })
    expect(String(sent.at(-1)?.content)).toContain('spend left this month: 24%')
  })

  it('says it is past the Spend Cap instead of calling the model', async () => {
    const { ask, requests } = coach({ spent: SPEND_CAP })

    const { outcome, events } = await ask('Why is Tuesday easy?', 'message')
    const again = await ask('Why is Tuesday easy?', 'message')

    expect(outcome).toBe('over cap')
    expect(requests).toEqual([])
    for (const { events: each } of [{ events }, again])
      expect(each.at(-1)).toEqual({
        type: 'done',
        outcome: 'over cap',
        resumesOn: '2027-01-01',
      })
  })

  it('answers at $12 once raised to $15, stops at $15, and is back at $10 the next month', async () => {
    const at = (dollars: number) => {
      const one = coach({ spent: dollars * 1_000_000 })
      one.raiseTo(HIGHEST_SPEND_CAP)
      return one
    }
    const raised = at(12)

    const { turn, outcome } = await raised.ask('Why is Tuesday easy?')
    const stopped = await at(15).ask('Why is Tuesday easy?')
    // The month after, with as much spent in it.
    raised.later(31 * 24 * 60)
    const nextMonth = await raised.ask('Why is Tuesday easy?')

    expect(outcome).toBe('answered')
    expect(JSON.stringify(turn?.messages)).toContain(
      'spend left this month: 20%'
    )
    expect(stopped.outcome).toBe('over cap')
    expect(nextMonth.outcome).toBe('over cap')
  })

  it('goes on past $10 in a turn during which the owner raised the Spend Cap', async () => {
    const { ask } = coach()

    const { outcome } = await ask(call('raise_cap', 'spend_elsewhere', 'week'))

    expect(outcome).toBe('answered')
  })

  it('stops a turn nobody asked for, and tells TrainWise, at 80% of a raised Spend Cap', async () => {
    const at = async (micros: number) => {
      const one = coach({ spent: micros })
      one.raiseTo(HIGHEST_SPEND_CAP)
      const { outcome } = await one.ask('Review it.', undefined, {
        activityId: 'run',
      })
      return { outcome, alerts: one.nearCap.mock.calls.length }
    }
    const near = HIGHEST_SPEND_CAP * 0.8

    expect(await at(SPEND_CAP * 0.8 - 1)).toEqual({
      outcome: 'answered',
      alerts: 0,
    })
    expect(await at(near - 1)).toEqual({ outcome: 'answered', alerts: 1 })
    expect(await at(near)).toEqual({ outcome: 'over cap', alerts: 0 })
  })

  it('stops before the next call once messages answered alongside used up the Spend Cap', async () => {
    const { ask, requests } = coach()

    const { outcome } = await ask(call('spend_elsewhere', 'week'))

    expect(outcome).toBe('over cap')
    expect(requests).toHaveLength(2)
  })

  it('tells TrainWise what a turn used, and nothing it said, read or wrote', async () => {
    const { ask, used } = coach()

    await ask(
      `call ${JSON.stringify([
        { name: 'week', input: { day: 'input-words' }, before: 'answer-words' },
      ])}`
    )

    expect(used).toHaveBeenCalledTimes(1)
    const [use] = used.mock.calls[0] ?? []
    expect(use).toMatchObject({
      outcome: 'answered',
      calls: 2,
      inputTokens: 2000,
      outputTokens: 200,
      micros: 2 * (1000 * 4 + 100 * 20),
      effort: 'low',
    })
    const logged = JSON.stringify(use)
    for (const said of ['input-words', 'answer-words', 'long-day'])
      expect(logged).not.toContain(said)
  })

  it('tells TrainWise what a turn read from and wrote to the prompt cache, and what that cost', async () => {
    const { ask, used } = coach()

    const { turn } = await ask('cached')

    expect(used).toHaveBeenCalledWith(
      expect.objectContaining({
        calls: 1,
        cacheReadTokens: 800,
        cacheWriteTokens: 200,
        micros: turn?.cost,
      })
    )
    expect(turn?.cost).toBe(1000 * 4 + 100 * 20 + 800 * 0.2 + 200 * 5)
  })

  it('tells TrainWise once, when the spend crosses 80% of the Spend Cap', async () => {
    const { ask, nearCap } = coach({ spent: SPEND_CAP * 0.8 - 1 })

    await ask(call('week'))

    expect(nearCap).toHaveBeenCalledTimes(1)
  })

  it('runs only on Claude Opus 5.5, never falling back to another model', async () => {
    const { ask, requests } = coach()

    await ask(call('week'))

    expect(requests).toHaveLength(2)
    for (const request of requests) {
      expect(request).toMatchObject({ model: 'claude-opus-5-5' })
      expect(request).not.toHaveProperty('fallbacks')
    }
  })

  it('counts a dated Claude Opus 5.5 at its own price', async () => {
    const { ask, failed } = coach()

    const { outcome, turn } = await ask('answer as claude-opus-5-5-20261101')

    expect(outcome).toBe('answered')
    expect(turn?.cost).toBe(1000 * 4 + 100 * 20)
    expect(failed).not.toHaveBeenCalled()
  })

  it.each(['claude-opus-5', 'claude-opus-4-8'])(
    'counts a call %s answered at the dearest Opus price, and reports it',
    async (model) => {
      const { ask, failed } = coach()

      const { outcome, turn } = await ask(`answer as ${model}`)

      expect(outcome).toBe('answered')
      expect(turn?.cost).toBe(1000 * 5 + 100 * 25)
      expect(failed).toHaveBeenCalledWith(expect.any(UnpricedModel))
    }
  )

  it('counts what a call that broke off part-way had used, and tells TrainWise once', async () => {
    const { ask, used } = coach()

    const { outcome, events, turn } = await ask('fail')

    expect(outcome).toBe('failed')
    expect(textOf(events)).toBe('')
    expect(turn?.answer).toBe('')
    // 1,000 tokens in, and 'Tuesday is easy because' streamed out, at about 4 characters a token.
    expect(turn?.cost).toBe(1000 * 4 + 6 * 20)
    expect(used).toHaveBeenCalledTimes(1)
    expect(used).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        calls: 1,
        micros: turn?.cost,
      })
    )
  })

  it('holds at least the most a call may cost while it runs, and counts only what it cost once it ends', async () => {
    const { ask, heldTimes, spentSince } = coach()

    const asked = ask('slowly 50 Why is Tuesday easy?')
    await heldTimes(1)
    const whileRunning = await spentSince()
    const { outcome } = await asked

    // The fake reads 1,000 tokens, and a call writes at most MAX_TOKENS, then the fake's 100.
    expect(whileRunning).toBeGreaterThanOrEqual(1000 * 4 + MAX_TOKENS * 20)
    expect(outcome).toBe('answered')
    expect(await spentSince()).toBe(1000 * 4 + 100 * 20)
  })

  it('near the Spend Cap, refuses a message while another one’s call is held past it, and answers once that call ends', async () => {
    const { ask, requests, heldTimes } = coach({ spent: SPEND_CAP - 100_000 })

    const first = ask('slowly 50 Why is Tuesday easy?')
    await heldTimes(1)
    const alongside = await ask('And tomorrow?')
    const answered = await first
    const after = await ask('And tomorrow?')

    expect(alongside.outcome).toBe('over cap')
    expect(answered.outcome).toBe('answered')
    expect(after.outcome).toBe('answered')
    expect(requests).toHaveLength(2)
  })

  it('counts nothing for a call the API refused before it started', async () => {
    const { ask, spentSince } = coach()

    const { outcome } = await ask('invalid')

    expect(outcome).toBe('failed')
    expect(await spentSince()).toBe(0)
  })

  it('sends a message already answered back as it was kept, without asking the model again', async () => {
    const { ask, requests } = coach()
    const first = await ask('Why is Tuesday easy?', 'message')

    const again = await ask('Why is Tuesday easy?', 'message')

    expect(requests).toHaveLength(1)
    expect(textOf(again.events)).toBe(textOf(first.events))
  })

  it('keeps only the question of a turn the model declined, so the Conversation can go on', async () => {
    const { ask } = coach()

    const { outcome, turn } = await ask('refuse')

    expect(outcome).toBe('declined')
    expect(turn?.messages).toEqual([{ role: 'user', content: 'refuse' }])
  })

  it.each([
    { reason: 'refusal', ends: 'declined' },
    { reason: 'max_tokens', ends: 'failed' },
    { reason: 'model_context_window_exceeded', ends: 'failed' },
  ])(
    'sends and keeps none of an answer that stopped part-way, by $reason, and ends $ends',
    async ({ reason, ends }) => {
      const { ask } = coach()
      const question = `stop ${reason} Run through it, and`

      const { outcome, events, turn } = await ask(question)

      expect(outcome).toBe(ends)
      expect(textOf(events)).toBe('')
      expect(turn?.answer).toBe('')
      expect(turn?.messages).toEqual([{ role: 'user', content: question }])
    }
  )

  it('remembers what a turn drafted even when it ends unanswered', async () => {
    const { ask } = coach()

    const { outcome, turn } = await ask(
      call('propose_workout_option', 'refuse')
    )

    expect(outcome).toBe('declined')
    expect(JSON.stringify(turn?.messages)).toContain('drafted-proposal')
  })

  it('calls the model no more once the Athlete stops it, remembering what it drafted, and reports no fault', async () => {
    const { ask, requests, used, failed, spentSince } = coach()

    const { outcome, turn } = await ask(
      call('propose_workout_option', 'stopped_meanwhile', 'week')
    )

    expect(outcome).toBe('stopped')
    expect(requests).toHaveLength(2)
    expect(turn).toMatchObject({ outcome: 'failed', answer: '', held: 0 })
    expect(JSON.stringify(turn?.messages)).toContain('drafted-proposal')
    expect(await spentSince()).toBe(2 * (1000 * 4 + 100 * 20))
    expect(used).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'stopped', calls: 2 })
    )
    expect(failed).not.toHaveBeenCalled()
  })

  it('keeps no answer of a turn stopped while its last call ran, so the Conversation never rests on one nobody saw', async () => {
    const { ask, heldTimes, stop } = coach()
    const question = 'slowly 50 Why is Tuesday easy?'

    const asked = ask(question, 'message')
    await heldTimes(1)
    await stop('message')
    const { outcome, turn } = await asked

    expect(outcome).toBe('stopped')
    expect(turn).toMatchObject({
      outcome: 'failed',
      answer: '',
      messages: [{ role: 'user', content: question }],
    })
  })

  it('thinks harder once it drafts a change, and says so in what it tells TrainWise', async () => {
    const { ask, requests, used } = coach()

    const { turn } = await ask(call('week', 'propose_workout_option'))

    expect(
      requests.map(
        (request) =>
          (request as { output_config?: { effort?: string } }).output_config
            ?.effort
      )
    ).toEqual(['low', 'low', 'high'])
    expect(used).toHaveBeenCalledWith(
      expect.objectContaining({ effort: 'high' })
    )
    expect(turn?.messages?.map(({ role }) => role)).toEqual(
      ['user', 'system', ...Array(3).fill(['assistant', 'user']).flat()].slice(
        0,
        -1
      )
    )
  })

  it('past its bound, has the API clear the older tool answers, keeping the ones this turn reads', async () => {
    const { ask, requests } = coach()
    await ask(call('long'))
    await ask(call('long'))
    const before = requests.length

    await ask(call('long', 'week'))

    // Every earlier answer is cleared, though at least one is always kept.
    expect(requests.slice(before)).toMatchObject(
      [1, 1, 2].map((keep) => ({
        beta: 'thinking-binding-controls-2026-08-01,context-management-2025-06-27',
        context_management: {
          edits: [
            {
              type: 'clear_tool_uses_20250919',
              trigger: { type: 'tool_uses', value: keep },
              keep: { type: 'tool_uses', value: keep },
            },
          ],
        },
      }))
    )
    expect(
      requests.slice(0, before).map((request) => request.context_management)
    ).toEqual(Array(before).fill(undefined))
  })

  it('asked after the prompt cache expired, has the API clear every earlier tool answer, as it does on a message soon after', async () => {
    const { ask, requests, later } = coach()
    await ask(call('week'))
    await ask(call('week'))
    later(12)
    const before = requests.length

    await ask(call('week'))
    later(1)
    await ask(call('week'))

    // Each first call keeps one answer, the newest from before; each second call keeps the turn's own.
    expect(
      requests
        .slice(before)
        .map((request) => request.context_management?.edits[0]?.keep.value)
    ).toEqual([1, 1, 1, 2])
    expect(
      requests.slice(0, before).map((request) => request.context_management)
    ).toEqual(Array(before).fill(undefined))
  })

  it('answers when the API refuses to clear old tool answers, by asking again without clearing, and reports it', async () => {
    const { ask, requests, clearingRefused } = coach({ dropsBetas: true })
    await ask(call('long'))
    await ask(call('long'))

    const { outcome } = await ask(call('week'))

    expect(outcome).toBe('answered')
    expect(clearingRefused).toHaveBeenCalledTimes(2)
    expect(requests.at(-1)).not.toHaveProperty('context_management')
  })

  it('tells the model what was wrong with an input its tool cannot take, and reports no fault', async () => {
    const { ask, requests, rejected, failed } = coach()
    const input = { from: '1 December' }

    const { outcome, turn } = await ask(
      `call ${JSON.stringify([{ name: 'days', input }])}`
    )

    expect(outcome).toBe('answered')
    expect(turn?.toolCalls).toMatchObject([{ name: 'days', input }])
    // The model hears the refusal, so it can ask again.
    expect(requests.at(-1)?.messages.at(-1)).toMatchObject({
      content: [{ type: 'tool_result', is_error: true }],
    })
    expect(rejected).toHaveBeenCalledWith('days', ['from'])
    expect(failed).not.toHaveBeenCalled()
  })

  it('reports a tool’s fault by the tool’s name, and never tells the model the error', async () => {
    const { ask, failed } = coach()

    const { events } = await ask(call('broken'))

    expect(textOf(events)).not.toContain('training.secret')
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'ToolFailed', tool: 'broken' })
    )
  })

  it('tells a retry to wait while another request answers it, and takes over one whose request died', async () => {
    const { ask, requests, inFlight } = coach()
    inFlight('answering', 1)
    inFlight('died', 30)

    const waiting = await ask('Why is Tuesday easy?', 'answering')
    const retried = await ask('Why is Tuesday easy?', 'died')

    expect(waiting.outcome).toBe('answering')
    expect(retried.outcome).toBe('answered')
    expect(requests).toHaveLength(1)
  })

  it('answers from what it has read once its calls run out, rather than ending with nothing', async () => {
    const { ask, requests } = coach()

    const { outcome, events } = await ask(
      call(...Array.from({ length: MAX_CALLS + 1 }, () => 'week'))
    )

    expect(outcome).toBe('answered')
    expect(requests).toHaveLength(MAX_CALLS)
    expect(textOf(events)).toContain('From what I have read so far.')
  })

  it('ends a turn failed when a call stalls past its timeout, and reports it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { ask, failed, used } = coach()

    const asked = ask(`slowly ${2 * CALL_TIMEOUT_MS} Why is Tuesday easy?`)
    await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS)

    expect((await asked).outcome).toBe('failed')
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'CoachTimedOut' })
    )
    expect(used).toHaveBeenCalledTimes(1)
    expect(used).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' })
    )
  })

  it('ends a turn failed at its deadline when it hangs outside a call, and keeps it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { ask, failed } = coach({ hangs: 'history' })

    const asked = ask('Why is Tuesday easy?', 'message')
    for (let minute = 0; minute < 8; minute++)
      await vi.advanceTimersByTimeAsync(60_000)

    expect((await asked).outcome).toBe('failed')
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'CoachTimedOut' })
    )
  })

  it('gives up on keeping a turn whose write hangs, so the request ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { ask } = coach({ hangs: 'finish' })

    const settled = expect(ask('Why is Tuesday easy?')).rejects.toThrow(
      'Keeping the turn took too long.'
    )
    // The write starts once the model has answered, so time moves on a minute at a time.
    for (let minute = 0; minute < 10; minute++)
      await vi.advanceTimersByTimeAsync(60_000)

    await settled
  })

  it('remembers a Proposal a tool drafts after the turn was cut off, so a later turn knows of it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { ask, draft, drafting } = coach({ hangs: 'drafting' })

    const asked = ask(call('propose_workout_option'))
    await vi.waitFor(() => expect(drafting()).toBe(true))
    await vi.advanceTimersByTimeAsync(TURN_DEADLINE_MS)
    draft()

    const { outcome, events, turn } = await asked
    expect(outcome).toBe('failed')
    expect(JSON.stringify(turn?.messages)).toContain('drafted-proposal')
    expect(events.at(-1)).toMatchObject({ type: 'done' })
  })
})
