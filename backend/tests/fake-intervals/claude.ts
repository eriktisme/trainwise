import type { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { PREPARE_OPENING } from '@/domain/contexts/coaching/domain/prepare'
import {
  REVIEW_AGAIN_OPENING,
  REVIEW_MAY_PROPOSE,
  REVIEW_OPENING,
} from '@/domain/contexts/coaching/domain/workout-review'

/** What each call to the fake Claude reports it used. */
export const FAKE_USAGE = { input_tokens: 1000, output_tokens: 100 } as const

/** What a call answered `cached` also reports it read from and wrote to the prompt cache. */
export const FAKE_CACHE_USAGE = {
  cache_read_input_tokens: 800,
  cache_creation_input_tokens: 200,
} as const

/** The gateway token the local API sends to the fake Claude; never a real one. */
export const FAKE_GATEWAY_TOKEN = 'local-only-gateway-token'

interface Block {
  readonly type: string
  readonly text?: string
  readonly content?: unknown
}

interface Message {
  readonly role: string
  readonly content: string | readonly Block[]
}

const textOf = (content: Message['content']): string =>
  typeof content === 'string'
    ? content
    : content.map((block) => block.text ?? '').join('')

const isToolResults = (message: Message) =>
  typeof message.content !== 'string' &&
  message.content.some((block) => block.type === 'tool_result')

const resultText = (block: Block): string =>
  typeof block.content === 'string'
    ? block.content
    : Array.isArray(block.content)
      ? (block.content as Block[]).map((each) => each.text ?? '').join('')
      : ''

const SLOWLY = /^slowly (\d+) /
const THINKING = 'thinking '
const STOPS = /^stop (\S+) (.+)$/s

// A script, how long to wait before each answer to it, and whether each answer starts with a thinking block.
const scriptOf = (asked: string) => {
  const slowly = SLOWLY.exec(asked)
  const rest = slowly === null ? asked : asked.slice(slowly[0].length)
  const thinks = rest.startsWith(THINKING)
  return {
    script: thinks ? rest.slice(THINKING.length) : rest,
    waitMs: slowly === null ? 0 : Number(slowly[1]),
    thinks,
  }
}

const lastAskedOf = (messages: readonly Message[]): string =>
  textOf(
    messages.findLast(
      (message) => message.role === 'user' && !isToolResults(message)
    )?.content ?? ''
  )

interface Call {
  readonly name: string
  readonly input: unknown
  readonly before?: string
}

type Reply =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'tools'
      readonly calls: readonly Call[]
      readonly before?: string
    }
  | { readonly kind: 'refusal' }
  | { readonly kind: 'stopped'; readonly reason: string; readonly text: string }
  | { readonly kind: 'model'; readonly model: string }
  | { readonly kind: 'fail' }
  | { readonly kind: 'cached' }

const DAY_MS = 86_400_000

// What a tool answered, read back as JSON.
const answerOf = (message: Message | undefined): unknown =>
  JSON.parse(
    message === undefined
      ? 'null'
      : (message.content as Block[]).map(resultText).join('')
  )

/*
 * As a good Coach prepares a Proposal it was not asked for: reads next
 * Week, the Workout Options of its first Workout still planned, drafts the
 * first that breaks no rule, and explains it; with none, it drafts nothing.
 */
const preparing = (
  messages: readonly Message[],
  results: readonly Message[]
): Reply => {
  const today = /, (\d{4}-\d{2}-\d{2})\. AI spend/.exec(
    messages.map(({ content }) => textOf(content)).join('\n')
  )?.[1]
  if (today === undefined)
    return { kind: 'text', text: 'I could not tell today.' }
  const week = answerOf(results[0]) as {
    workouts?: { id: string; kind: string; status: string }[]
  } | null
  const workout = week?.workouts?.find(
    ({ kind, status }) => kind !== 'goal-event' && status === 'planned'
  )
  const options = answerOf(results[1]) as
    | {
        kind: string
        date: { date: string }
        swapWith: string | null
        breaks: unknown[]
      }[]
    | null
  const offered = options?.find(({ breaks }) => breaks.length === 0)
  if (results.length === 0)
    return {
      kind: 'tools',
      calls: [
        {
          name: 'week',
          input: {
            day: new Date(Date.parse(`${today}T00:00:00Z`) + 7 * DAY_MS)
              .toISOString()
              .slice(0, 10),
          },
        },
      ],
    }
  if (workout === undefined)
    return { kind: 'text', text: 'Next week holds nothing I can change.' }
  if (results.length === 1)
    return {
      kind: 'tools',
      calls: [{ name: 'workout_options', input: { workoutId: workout.id } }],
    }
  if (offered === undefined)
    return {
      kind: 'text',
      text: 'No change fits within the rules, so I drafted none.',
    }
  if (results.length === 2)
    return {
      kind: 'tools',
      calls: [
        {
          name: 'propose_workout_option',
          input: {
            workoutId: workout.id,
            kind: offered.kind,
            date: offered.date.date,
            swapWith: offered.swapWith,
          },
        },
      ],
    }
  return {
    kind: 'text',
    text: 'TrainWise noticed something, so I prepared a change. Nothing changes until you accept it in the app, and you can decline it.',
  }
}

/*
 * As a good Coach writes a Workout Review: reads the Activity's day, and
 * when it may draft, prepares a Proposal as `preparing` does, then writes
 * the review; adding to one after a rating reads the day again and adds a
 * sentence.
 */
const reviewing = (
  messages: readonly Message[],
  asked: string,
  results: readonly Message[]
): Reply => {
  const day = /Activity of (\d{4}-\d{2}-\d{2})/.exec(asked)?.[1]
  if (results.length === 0)
    return {
      kind: 'tools',
      calls: [{ name: 'activities', input: { from: day, until: day } }],
    }
  if (asked.startsWith(REVIEW_AGAIN_OPENING))
    return {
      kind: 'text',
      text: 'Knowing how hard it felt, keep the next easy days truly easy.',
    }
  const next = asked.includes(REVIEW_MAY_PROPOSE)
    ? preparing(messages, results.slice(1))
    : null
  if (next !== null && next.kind !== 'text') return next
  // As a good Coach does, it says to keep the coming days only when it changed none of them.
  return {
    kind: 'text',
    text:
      results.length === 4
        ? 'This session stood out against its plan, so I drafted a change to the coming days; nothing changes until you accept it in the app, and you can decline it.'
        : 'This session stood out against its plan, so keep the next days as planned and see how the next one feels.',
  }
}

/*
 * Answers as a script in the Athlete's last message says, so a test can
 * drive the Coach's tools without a model: `call [{"name": ..., "input":
 * ...}, ...]` calls each tool in turn, first writing a step's `before` text
 * when it has one, and then answers with what they returned, a step that
 * is a list calling its tools in one message, as the model may, with a step
 * named `refuse` refusing there and a last step named `say` adding its input
 * as the answer's last line, or one named `reply` answering with its input
 * alone, as a model writes an answer, `refuse` refuses,
 * `stop <reason> <text>` writes the text and stops there for that reason,
 * such as `refusal` part-way or `max_tokens`,
 * `answer as <model>` is answered by that model, `fail` breaks off part-way,
 * `cached` is answered reporting prompt cache reads and writes,
 * `invalid` is refused before any answer starts,
 * a message TrainWise sends to prepare a Proposal is answered as `preparing`
 * does, one asking for a Workout Review as `reviewing` does, and anything else is answered in a sentence. `slowly <ms> ` before
 * any of these waits that long before each answer, or until a test posts to
 * `/_fake/claude/release`, and `thinking ` after it
 * starts each streamed answer with a thinking block.
 */
export const replyTo = (messages: readonly Message[]): Reply => {
  const lastAsked = messages.findLastIndex(
    (message) => message.role === 'user' && !isToolResults(message)
  )
  const asked = scriptOf(textOf(messages[lastAsked]?.content ?? '')).script
  const results = messages.slice(lastAsked + 1).filter(isToolResults)
  if (asked === 'refuse') return { kind: 'refusal' }
  const [, reason, text] = STOPS.exec(asked) ?? []
  if (reason !== undefined && text !== undefined)
    return { kind: 'stopped', reason, text }
  if (asked.startsWith('answer as '))
    return { kind: 'model', model: asked.slice('answer as '.length) }
  if (asked === 'fail') return { kind: 'fail' }
  if (asked === 'cached') return { kind: 'cached' }
  if (asked.startsWith(PREPARE_OPENING)) return preparing(messages, results)
  if (
    asked.startsWith(REVIEW_OPENING) ||
    asked.startsWith(REVIEW_AGAIN_OPENING)
  )
    return reviewing(messages, asked, results)
  if (!asked.startsWith('call '))
    return { kind: 'text', text: `You asked: ${asked}` }
  const steps = JSON.parse(asked.slice('call '.length)) as (Call | Call[])[]
  const next = steps[results.length]
  if (Array.isArray(next)) return { kind: 'tools', calls: next }
  if (
    (next?.name === 'refuse' ||
      next?.name === 'say' ||
      next?.name === 'reply') &&
    'before' in next
  )
    throw new Error(`A ${next.name} step writes no text before it.`)
  if (next?.name === 'refuse') return { kind: 'refusal' }
  const returned = results
    .flatMap((message) => message.content as Block[])
    .map(resultText)
  if (next?.name === 'reply') return { kind: 'text', text: String(next.input) }
  if (next?.name === 'say')
    return { kind: 'text', text: [...returned, String(next.input)].join('\n') }
  if (next !== undefined)
    return { kind: 'tools', calls: [next], before: next.before }
  return { kind: 'text', text: returned.join('\n') }
}

const event = (data: object) =>
  `event: ${(data as { type: string }).type}\ndata: ${JSON.stringify(data)}\n\n`

const messageStart = (model: string, cache = {}) =>
  event({
    type: 'message_start',
    message: {
      id: `msg_${crypto.randomUUID()}`,
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: {
        input_tokens: FAKE_USAGE.input_tokens,
        output_tokens: 0,
        ...cache,
      },
    },
  })

const textBlock = (index: number, text: string) =>
  [
    event({
      type: 'content_block_start',
      index,
      content_block: { type: 'text', text: '' },
    }),
    event({
      type: 'content_block_delta',
      index,
      delta: { type: 'text_delta', text },
    }),
    event({ type: 'content_block_stop', index }),
  ].join('')

const textDelta = (text: string) => ({ type: 'text_delta', text })

/** The stream the Messages API would send for the reply, starting with a thinking block signed with `thinking` when given. */
export const streamOf = (
  model: string,
  reply: Reply,
  thinking?: string
): string => {
  if (reply.kind === 'fail')
    return [
      messageStart(model),
      textBlock(0, 'Tuesday is easy because'),
      event({
        type: 'error',
        error: { type: 'overloaded_error', message: 'Overloaded' },
      }),
    ].join('')
  if (reply.kind === 'model')
    return streamOf(reply.model, { kind: 'text', text: 'Tuesday is easy.' })
  // Text the model writes before a tool call comes as its own block, ahead of the call.
  const said =
    reply.kind === 'tools' && reply.before !== undefined
      ? [{ start: { type: 'text', text: '' }, delta: textDelta(reply.before) }]
      : []
  const thought =
    thinking === undefined
      ? []
      : [
          {
            start: { type: 'thinking', thinking: '', signature: '' },
            deltas: [
              { type: 'thinking_delta', thinking: 'What do they need?' },
              { type: 'signature_delta', signature: thinking },
            ],
          },
        ]
  const blocks = [
    ...thought,
    ...said.map(({ start, delta }) => ({ start, deltas: [delta] })),
    ...(reply.kind === 'tools'
      ? reply.calls.map(({ name, input }) => ({
          start: {
            type: 'tool_use',
            id: `toolu_${crypto.randomUUID()}`,
            name,
            input: {},
          },
          deltas: [
            {
              type: 'input_json_delta',
              partial_json: JSON.stringify(input),
            },
          ],
        }))
      : [
          {
            start: { type: 'text', text: '' },
            deltas: [
              textDelta(
                reply.kind === 'text' || reply.kind === 'stopped'
                  ? reply.text
                  : reply.kind === 'cached'
                    ? 'Tuesday is easy.'
                    : ''
              ),
            ],
          },
        ]),
  ]
  const stopReason =
    reply.kind === 'tools'
      ? 'tool_use'
      : reply.kind === 'refusal'
        ? 'refusal'
        : reply.kind === 'stopped'
          ? reply.reason
          : 'end_turn'
  return [
    messageStart(model, reply.kind === 'cached' ? FAKE_CACHE_USAGE : {}),
    ...blocks.flatMap((block, index) => [
      event({ type: 'content_block_start', index, content_block: block.start }),
      ...block.deltas.map((delta) =>
        event({ type: 'content_block_delta', index, delta })
      ),
      event({ type: 'content_block_stop', index }),
    ]),
    event({
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: FAKE_USAGE.output_tokens },
    }),
    event({ type: 'message_stop' }),
  ].join('')
}

/** The whole message the Messages API would answer with, as a batch's result holds it. */
const messageOf = (model: string, reply: Reply): object => {
  if (reply.kind === 'model')
    return messageOf(reply.model, { kind: 'text', text: 'Tuesday is easy.' })
  const said =
    reply.kind === 'tools' && reply.before !== undefined
      ? [{ type: 'text', text: reply.before }]
      : []
  return {
    id: `msg_${crypto.randomUUID()}`,
    type: 'message',
    role: 'assistant',
    model,
    content: [
      ...said,
      ...(reply.kind === 'tools'
        ? reply.calls.map(({ name, input }) => ({
            type: 'tool_use',
            id: `toolu_${crypto.randomUUID()}`,
            name,
            input,
          }))
        : [
            {
              type: 'text',
              text:
                reply.kind === 'text' || reply.kind === 'stopped'
                  ? reply.text
                  : reply.kind === 'cached'
                    ? 'Tuesday is easy.'
                    : '',
            },
          ]),
    ],
    stop_reason:
      reply.kind === 'tools'
        ? 'tool_use'
        : reply.kind === 'refusal'
          ? 'refusal'
          : reply.kind === 'stopped'
            ? reply.reason
            : 'end_turn',
    stop_sequence: null,
    usage: {
      ...FAKE_USAGE,
      ...(reply.kind === 'cached' ? FAKE_CACHE_USAGE : {}),
    },
  }
}

interface Params {
  readonly model: string
  readonly messages: Message[]
  readonly tool_choice?: { readonly type: string }
}

// Told to call no tool, it answers with what it has.
const answerTo = ({ messages, tool_choice }: Params): Reply => {
  const reply = replyTo(messages)
  return reply.kind === 'tools' && tool_choice?.type === 'none'
    ? { kind: 'text', text: 'From what I have read so far.' }
    : reply
}

/*
 * What a thinking block is bound to: the start of the request it came from,
 * its instructions and tools, as Opus 5.5 binds one. Any short digest does,
 * since only the fake reads it back.
 */
const boundTo = (body: { system?: unknown; tools?: unknown }): string => {
  let hash = 5381
  for (const char of JSON.stringify([body.system, body.tools]))
    hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0
  return `sig_${hash.toString(16)}`
}

// Where each thinking block bound to another request sits, as the API names it.
const mismatchedThinking = (
  messages: readonly Message[],
  signature: string
): string[] =>
  messages.flatMap((message, m) =>
    message.role !== 'assistant' || typeof message.content === 'string'
      ? []
      : message.content.flatMap((block, b) =>
          block.type === 'thinking' &&
          (block as { signature?: string }).signature !== signature
            ? [`messages.${m}.content.${b}`]
            : []
        )
  )

const THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01'

const invalidRequest = (message: string) =>
  ({
    type: 'error',
    error: { type: 'invalid_request_error', message },
  }) as const

const unauthorized = (header: string | undefined) =>
  header !== `Bearer ${FAKE_GATEWAY_TOKEN}`

/*
 * The Message Batches the fake holds, each ended as soon as it is sent, by
 * ID, with its results as the JSON Lines Anthropic serves; in memory, so
 * they last as long as the local Worker.
 */
const batches = new Map<
  string,
  { readonly results: string; readonly count: number; madeAt: string }
>()

const batchOf = (
  id: string,
  origin: string,
  { count, madeAt }: { readonly count: number; readonly madeAt: string }
) => ({
  id,
  type: 'message_batch',
  processing_status: 'ended',
  request_counts: {
    processing: 0,
    succeeded: count,
    errored: 0,
    canceled: 0,
    expired: 0,
  },
  created_at: madeAt,
  ended_at: madeAt,
  expires_at: new Date(Date.now() + DAY_MS).toISOString(),
  archived_at: null,
  cancel_initiated_at: null,
  // Anthropic's own address, which the Coach never follows.
  results_url: `${origin}/v1/messages/batches/${id}/results`,
})

const NOT_FOUND = {
  type: 'error',
  error: { type: 'not_found_error', message: 'Not found' },
} as const

/*
 * A stand-in for the Messages API and the Message Batches API behind
 * Cloudflare AI Gateway, served by the same Worker as the fake
 * Intervals.icu, so no test or local run ever calls the model or spends on
 * it. A batch answers each request as a streamed call would be answered,
 * one that `fail`s ending errored, as an overloaded model's does.
 */
export const addFakeClaude = (app: Hono): void => {
  const failing: number[] = []
  let released = 0
  // For tests: ends the wait of every answer asked for `slowly`.
  app.post('/_fake/claude/release', (c) => {
    released += 1
    return c.json({ released })
  })
  // For tests: a batch made earlier, at `at`, as one a send long ago made.
  app.post('/_fake/claude/batches/:id/made', async (c) => {
    const batch = batches.get(c.req.param('id'))
    if (batch === undefined) return c.json(NOT_FOUND, 404)
    const { at } = await c.req.json<{ at: string }>()
    batches.set(c.req.param('id'), { ...batch, madeAt: at })
    return c.json({})
  })
  // For tests: the next `times` reads, cancels and deletes of a batch fail with `status`, such as 529, the SDK's own retries counted.
  app.post('/_fake/claude/batches/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({})
  })
  app.use('/anthropic/v1/messages/batches/*', async (c, next) => {
    if (unauthorized(c.req.header('cf-aig-authorization')))
      return c.json(
        { type: 'error', error: { type: 'authentication_error' } },
        401
      )
    const status = failing.shift()
    return status === undefined
      ? next()
      : c.json(
          { type: 'error', error: { type: 'overloaded_error' } },
          status as ContentfulStatusCode,
          { 'retry-after-ms': '0' }
        )
  })
  app.post('/anthropic/v1/messages/batches', async (c) => {
    if (unauthorized(c.req.header('cf-aig-authorization')))
      return c.json(
        { type: 'error', error: { type: 'authentication_error' } },
        401
      )
    const { requests } = await c.req.json<{
      requests: { custom_id: string; params: Params }[]
    }>()
    const id = `msgbatch_${crypto.randomUUID().replaceAll('-', '')}`
    const results = requests
      .map(({ custom_id, params }) => {
        const reply = answerTo(params)
        return JSON.stringify({
          custom_id,
          result:
            reply.kind === 'fail'
              ? {
                  type: 'errored',
                  error: {
                    type: 'error',
                    error: { type: 'overloaded_error', message: 'Overloaded' },
                  },
                }
              : { type: 'succeeded', message: messageOf(params.model, reply) },
        })
      })
      .join('\n')
    const batch = {
      results,
      count: requests.length,
      madeAt: new Date().toISOString(),
    }
    batches.set(id, batch)
    return c.json(batchOf(id, new URL(c.req.url).origin, batch))
  })
  // Newest first, all on one page.
  app.get('/anthropic/v1/messages/batches', (c) => {
    if (unauthorized(c.req.header('cf-aig-authorization')))
      return c.json(
        { type: 'error', error: { type: 'authentication_error' } },
        401
      )
    const data = [...batches]
      .toReversed()
      .map(([id, batch]) => batchOf(id, new URL(c.req.url).origin, batch))
    return c.json({
      data,
      has_more: false,
      first_id: data.at(0)?.id ?? null,
      last_id: data.at(-1)?.id ?? null,
    })
  })
  app.get('/anthropic/v1/messages/batches/:id', (c) => {
    const batch = batches.get(c.req.param('id'))
    return batch === undefined
      ? c.json(NOT_FOUND, 404)
      : c.json(batchOf(c.req.param('id'), new URL(c.req.url).origin, batch))
  })
  app.get('/anthropic/v1/messages/batches/:id/results', (c) => {
    const batch = batches.get(c.req.param('id'))
    return batch === undefined
      ? c.json(NOT_FOUND, 404)
      : c.body(batch.results, 200, { 'Content-Type': 'application/binary' })
  })
  app.post('/anthropic/v1/messages/batches/:id/cancel', (c) => {
    const batch = batches.get(c.req.param('id'))
    return batch === undefined
      ? c.json(NOT_FOUND, 404)
      : c.json(batchOf(c.req.param('id'), new URL(c.req.url).origin, batch))
  })
  app.delete('/anthropic/v1/messages/batches/:id', (c) => {
    const id = c.req.param('id')
    if (!batches.delete(id)) return c.json(NOT_FOUND, 404)
    return c.json({ id, type: 'message_batch_deleted' })
  })
  app.post('/anthropic/v1/messages', async (c) => {
    if (unauthorized(c.req.header('cf-aig-authorization')))
      return c.json(
        { type: 'error', error: { type: 'authentication_error' } },
        401
      )
    const body = await c.req.json<{
      model: string
      messages: Message[]
      system?: unknown
      tools?: unknown
      tool_choice?: { type: string }
      context_management?: unknown
      thinking?: {
        block_binding?: { prefix_mismatch_behavior?: string }
      }
    }>()
    // Only with its beta does the binding control count; what the API does with it sent alone is left unfaked.
    const dropping =
      (c.req.header('anthropic-beta') ?? '').includes(THINKING_BINDING_BETA) &&
      body.thinking?.block_binding?.prefix_mismatch_behavior === 'drop_block'
    // As Opus 5.5 refuses a thinking block from a request that began otherwise, such as before a deploy changed the tools, unless asked to drop it.
    const signature = boundTo(body)
    const [mismatched] = mismatchedThinking(body.messages, signature)
    if (mismatched !== undefined && !dropping)
      return c.json(
        invalidRequest(
          `${mismatched}: Invalid signature in thinking block. The block is bound to a different conversation.`
        ),
        400
      )
    // As the Messages API answers clearing sent without its beta.
    if (
      body.context_management !== undefined &&
      !(c.req.header('anthropic-beta') ?? '').includes(
        'context-management-2025-06-27'
      )
    )
      return c.json(
        {
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message: 'context_management: Extra inputs are not permitted',
          },
        },
        400
      )
    const { script, waitMs, thinks } = scriptOf(lastAskedOf(body.messages))
    if (script === 'invalid')
      return c.json(
        {
          type: 'error',
          error: { type: 'invalid_request_error', message: 'Invalid request' },
        },
        400
      )
    // Polls rather than awaits a promise another request resolves, which workerd does not allow.
    const until = Date.now() + waitMs
    const releasedBefore = released
    const waits = () => released === releasedBefore && Date.now() < until
    while (waits()) await new Promise((resolve) => setTimeout(resolve, 20))
    return c.body(
      streamOf(body.model, answerTo(body), thinks ? signature : undefined),
      200,
      { 'Content-Type': 'text/event-stream' }
    )
  })
}
