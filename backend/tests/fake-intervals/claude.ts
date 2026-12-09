import type { Hono } from 'hono'

/** What each call to the fake Claude reports it used. */
export const FAKE_USAGE = { input_tokens: 1000, output_tokens: 100 } as const

/** The model the fake Claude falls back to when told to, as the API's server-side fallback would. */
export const FAKE_FALLBACK_MODEL = 'claude-opus-4-8'

/** What the declined attempt of a fallback reports it used, before the fallback model answers. */
export const FAKE_DECLINED_USAGE = {
  input_tokens: 1000,
  output_tokens: 50,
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

type Reply =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'tool'; readonly name: string; readonly input: unknown }
  | { readonly kind: 'refusal' }
  | { readonly kind: 'fallback' }
  | { readonly kind: 'fail' }

/*
 * Answers as a script in the Athlete's last message says, so a test can
 * drive the Coach's tools without a model: `call [{"name": ..., "input":
 * ...}, ...]` calls each tool in turn and then answers with what they
 * returned, with a step named `refuse` refusing there, `refuse` refuses,
 * `fall back` is declined part-way and answered by another model, `fail`
 * breaks off part-way, and anything else is answered in a sentence.
 */
export const replyTo = (messages: readonly Message[]): Reply => {
  const lastAsked = messages.findLastIndex(
    (message) => message.role === 'user' && !isToolResults(message)
  )
  const asked = textOf(messages[lastAsked]?.content ?? '')
  const results = messages.slice(lastAsked + 1).filter(isToolResults)
  if (asked === 'refuse') return { kind: 'refusal' }
  if (asked === 'fall back') return { kind: 'fallback' }
  if (asked === 'fail') return { kind: 'fail' }
  if (!asked.startsWith('call '))
    return { kind: 'text', text: `You asked: ${asked}` }
  const calls = JSON.parse(asked.slice('call '.length)) as {
    name: string
    input: unknown
  }[]
  const next = calls[results.length]
  if (next?.name === 'refuse') return { kind: 'refusal' }
  if (next !== undefined) return { kind: 'tool', ...next }
  return {
    kind: 'text',
    text: results
      .flatMap((message) => message.content as Block[])
      .map(resultText)
      .join('\n'),
  }
}

const event = (data: object) =>
  `event: ${(data as { type: string }).type}\ndata: ${JSON.stringify(data)}\n\n`

const messageStart = (model: string) =>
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
      usage: { input_tokens: FAKE_USAGE.input_tokens, output_tokens: 0 },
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

/** The stream the Messages API would send for the reply. */
export const streamOf = (model: string, reply: Reply): string => {
  if (reply.kind === 'fail')
    return [
      messageStart(model),
      textBlock(0, 'Tuesday is easy because'),
      event({
        type: 'error',
        error: { type: 'overloaded_error', message: 'Overloaded' },
      }),
    ].join('')
  // Declined mid-stream: the partial stays, a fallback block marks the switch, and only the iterations name both models.
  if (reply.kind === 'fallback')
    return [
      messageStart(model),
      textBlock(0, 'Tuesday is easy '),
      event({
        type: 'content_block_start',
        index: 1,
        content_block: {
          type: 'fallback',
          from: { model },
          to: { model: FAKE_FALLBACK_MODEL },
        },
      }),
      event({ type: 'content_block_stop', index: 1 }),
      textBlock(2, 'because Monday was long.'),
      event({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: {
          ...FAKE_USAGE,
          iterations: [
            { type: 'message', model, ...FAKE_DECLINED_USAGE },
            {
              type: 'fallback_message',
              model: FAKE_FALLBACK_MODEL,
              ...FAKE_USAGE,
            },
          ],
        },
      }),
      event({ type: 'message_stop' }),
    ].join('')
  const block =
    reply.kind === 'tool'
      ? {
          start: {
            type: 'tool_use',
            id: `toolu_${crypto.randomUUID()}`,
            name: reply.name,
            input: {},
          },
          delta: {
            type: 'input_json_delta',
            partial_json: JSON.stringify(reply.input),
          },
        }
      : {
          start: { type: 'text', text: '' },
          delta: {
            type: 'text_delta',
            text: reply.kind === 'text' ? reply.text : '',
          },
        }
  const stopReason =
    reply.kind === 'tool'
      ? 'tool_use'
      : reply.kind === 'refusal'
        ? 'refusal'
        : 'end_turn'
  return [
    messageStart(model),
    event({
      type: 'content_block_start',
      index: 0,
      content_block: block.start,
    }),
    event({ type: 'content_block_delta', index: 0, delta: block.delta }),
    event({ type: 'content_block_stop', index: 0 }),
    event({
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: FAKE_USAGE.output_tokens },
    }),
    event({ type: 'message_stop' }),
  ].join('')
}

/*
 * A stand-in for the Messages API behind Cloudflare AI Gateway, served by the
 * same Worker as the fake Intervals.icu, so no test or local run ever calls
 * the model or spends on it.
 */
export const addFakeClaude = (app: Hono): void => {
  app.post('/anthropic/v1/messages', async (c) => {
    if (c.req.header('cf-aig-authorization') !== `Bearer ${FAKE_GATEWAY_TOKEN}`)
      return c.json(
        { type: 'error', error: { type: 'authentication_error' } },
        401
      )
    const body = await c.req.json<{ model: string; messages: Message[] }>()
    return c.body(streamOf(body.model, replyTo(body.messages)), 200, {
      'Content-Type': 'text/event-stream',
    })
  })
}
