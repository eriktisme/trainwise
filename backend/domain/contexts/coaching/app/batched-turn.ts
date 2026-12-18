import { NotFoundError } from '@anthropic-ai/sdk'
import {
  type BetaRunnableTool,
  runRunnableTool,
} from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import {
  BETA_CLIENT_TOOL_UNION_KEYS,
  type BetaMessageParam,
  type BetaToolResultBlockParam,
  type BetaToolUnion,
  type BetaToolUseBlock,
} from '@anthropic-ai/sdk/resources/beta'
import type { BetaMessageBatchIndividualResponse } from '@anthropic-ai/sdk/resources/beta/messages/batches'
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { CoachOutcome } from '@repo/contracts'

import { INSTRUCTIONS, MAX_CALLS, turnNote } from '../domain/instructions'
import {
  COACH_MODEL,
  costOf,
  crossesAlert,
  isCoachModel,
  monthStartOf,
  mostOf,
  NEAR_CAP,
  UnpricedModel,
} from '../domain/spend'
import {
  type Asked,
  DRAFTING,
  EFFORT,
  MAX_TOKENS,
  recorded,
  THINKING_BINDING_BETA,
  unfinished,
} from './ask-coach'
import type {
  CoachDrafted,
  CoachPorts,
  Progress,
  ToolCall,
  TurnUse,
} from './ports'

/*
 * A turn nobody waits on, answered through the Message Batches API at half
 * the price: each call to the model is a batch of its own, sent by one step
 * and read by a later one, minutes to hours apart, with the turn's messages
 * kept in its row between them. The steps are run in order by a Workflow,
 * as coaching/README.md describes under When the Coach acts on its own.
 */

// Its calls are minutes to hours apart, past the 5-minute cache, so each writes the hour-long one.
const HOUR_CACHE = { type: 'ephemeral', ttl: '1h' } as const

/** What one call of a batched turn used, added up for the turn's log line. */
export type CallUse = Omit<TurnUse, 'outcome' | 'ms'>

/** What a batched turn does once a call's batch ended: answer its tool calls, send the call again, or settle. */
export type Collected = 'tools' | 'again' | CoachOutcome

/**
 * Keeps the turn, with the message and its note, from `startedAt`, the same
 * however often it is asked; never takes over one another started. Answers
 * `open`, or how it settled already, ending `over cap` past the near-cap
 * line without calling the model.
 */
export const openBatched = async (
  ports: CoachPorts,
  ask: Asked,
  startedAt: Date
): Promise<'open' | 'answering' | CoachOutcome> => {
  const kept = await ports.turns.find(ask.id)
  if (kept?.outcome != null) return kept.outcome
  if (kept === null) {
    const started = await ports.turns.start(
      {
        id: ask.id,
        conversationId: ask.conversationId,
        question: ask.text,
        startedAt,
        ...(ask.insightId === undefined ? {} : { insightId: ask.insightId }),
        ...(ask.activityId === undefined ? {} : { activityId: ask.activityId }),
      },
      new Date(0)
    )
    if (!started) return 'answering'
  } else if (kept.startedAt.getTime() !== startedAt.getTime())
    return 'answering'
  const progress = await ports.turns.progress(ask.id)
  if (progress === null) return 'answering'
  if (progress.messages.length > 0) return 'open'
  const spent = await ports.turns.spentSince(monthStartOf(ports.now()))
  if (spent >= NEAR_CAP) return settle(ports, ask.id, progress, 'over cap')
  await ports.turns.keep(
    ask.id,
    [
      { role: 'user', content: ask.text },
      { role: 'system', content: turnNote(await ports.today(), spent) },
    ],
    []
  )
  return 'open'
}

/**
 * Sends call `call` of the turn, its `attempt` at it, as a batch of one, and
 * holds the most it may cost against the Spend Cap until it is read; a
 * step sent again finds the batch it sent. Ends the turn `over cap` instead
 * once the month's spend reached the near-cap line.
 */
export const sendBatched = async (
  ports: CoachPorts,
  id: string,
  { call, attempt }: { readonly call: number; readonly attempt: number }
): Promise<
  { readonly batchId: string } | { readonly outcome: CoachOutcome }
> => {
  const sent = await ports.batches.sent(id, call, attempt)
  if (sent !== undefined) return { batchId: sent }
  const progress = await ports.turns.progress(id)
  if (progress === null) return { outcome: await settledAs(ports, id) }
  const spent = await ports.turns.spentSince(monthStartOf(ports.now()))
  if (spent >= NEAR_CAP)
    return { outcome: await settle(ports, id, progress, 'over cap') }
  const params = requestOf(
    ports.tools(() => {}),
    progress,
    call
  )
  await ports.turns.hold(
    id,
    mostOf(MAX_TOKENS, JSON.stringify(params).length, true)
  )
  let batchId: string
  try {
    ;({ id: batchId } = await ports.claude.beta.messages.batches.create({
      requests: [{ custom_id: id, params }],
      betas: [THINKING_BINDING_BETA],
    }))
  } catch (error) {
    // A batch never sent costs nothing.
    await ports.turns.spend(id, 0)
    throw error
  }
  await ports.batches.keep({ id: batchId, turnId: id, call, attempt })
  return { batchId }
}

/** Whether a batch has ended, so its result can be read. */
export const batchEnded = async (
  { claude }: Pick<CoachPorts, 'claude'>,
  batchId: string
): Promise<boolean> =>
  (await claude.beta.messages.batches.retrieve(batchId)).processing_status ===
  'ended'

/**
 * Reads the result of call `call`, counts what it cost at batch prices and
 * keeps the Coach's reply, then deletes the batch at Anthropic. A call that
 * expired or broke on Anthropic's side cost nothing and is sent `again`; a
 * reply with tool calls asks for its `tools` to be answered; any other
 * settles the turn as askCoach would.
 */
export const collectBatched = async (
  ports: CoachPorts,
  id: string,
  { call, batchId }: { readonly call: number; readonly batchId: string }
): Promise<{ readonly next: Collected; readonly use?: CallUse }> => {
  const progress = await ports.turns.progress(id)
  if (progress === null) return { next: await settledAs(ports, id) }
  const result = await resultOf(ports, batchId, id)
  if (result.type !== 'succeeded') {
    await ports.turns.spend(id, 0)
    await forget(ports, batchId)
    const again =
      result.type === 'expired' ||
      (result.type === 'errored' &&
        result.error.error.type !== 'invalid_request_error')
    return {
      next: again ? 'again' : await settle(ports, id, progress, 'failed'),
    }
  }
  const { message } = result
  // Kept already by a step that broke off after it, so it is neither counted nor kept twice.
  const read = progress.messages.at(-1)?.role === 'assistant'
  if (!read) {
    if (!isCoachModel(message.model))
      ports.failed(new UnpricedModel(message.model))
    const cost = costOf({
      model: message.model,
      usage: message.usage,
      batch: true,
    })
    await ports.turns.spend(id, cost)
    const spent = await ports.turns.spentSince(monthStartOf(ports.now()))
    if (crossesAlert(spent - cost, spent)) ports.nearCap()
    await ports.turns.keep(
      id,
      [...progress.messages, { role: 'assistant', content: message.content }],
      progress.toolCalls
    )
  }
  await forget(ports, batchId)
  const use: CallUse = {
    calls: 1,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    micros: costOf({ model: message.model, usage: message.usage, batch: true }),
    effort: effortOf(progress.toolCalls),
  }
  const kept: Progress = {
    ...progress,
    messages: read
      ? progress.messages
      : [...progress.messages, { role: 'assistant', content: message.content }],
  }
  const asked = message.content.some(({ type }) => type === 'tool_use')
  if (message.stop_reason === 'refusal')
    return {
      next: await settle(
        ports,
        id,
        kept,
        'declined',
        textOf(kept.messages.at(-1))
      ),
      use,
    }
  // A tool's input cut off by the token limit may still parse, so it is never run.
  if (asked && (message.stop_reason === 'max_tokens' || call >= MAX_CALLS))
    return { next: await settle(ports, id, kept, 'failed'), use }
  if (asked) return { next: 'tools', use }
  // An empty last word falls back to the last text before a tool, as askCoach does.
  const answer = textOf(kept.messages.at(-1)) || noted(kept.messages)
  return {
    next: await settle(
      ports,
      id,
      kept,
      answer === '' ? 'failed' : 'answered',
      answer
    ),
    use,
  }
}

/**
 * Runs the tools the Coach's last reply called, each recorded as askCoach
 * records it, and keeps their answers for the next call; `drafted` hears of
 * each Proposal one drafts. A step run again after the answers were kept
 * runs nothing.
 */
export const answerBatched = async (
  ports: CoachPorts,
  id: string,
  drafted: (event: CoachDrafted) => void
): Promise<'next' | CoachOutcome> => {
  const progress = await ports.turns.progress(id)
  if (progress === null) return settledAs(ports, id)
  const last = progress.messages.at(-1)
  if (last?.role !== 'assistant' || typeof last.content === 'string')
    return 'next'
  const calls: ToolCall[] = [...progress.toolCalls]
  const tools = new Map(
    ports
      .tools(drafted)
      .map((tool) => [
        tool.name,
        recorded(tool, calls, new Set(), () => {}, ports),
      ])
  )
  const answers: BetaToolResultBlockParam[] = []
  for (const block of last.content) {
    if (block.type !== 'tool_use') continue
    const tool = tools.get(block.name)
    if (tool === undefined) {
      answers.push({
        type: 'tool_result',
        tool_use_id: block.id,
        content: `Error: Tool '${block.name}' not found`,
        is_error: true,
      })
      continue
    }
    const toolUse = block as BetaToolUseBlock
    const { content, isError } = await runRunnableTool(tool, block.input, {
      toolUse,
      toolUseBlock: toolUse,
    })
    answers.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content,
      ...(isError ? { is_error: true } : {}),
    })
  }
  await ports.turns.keep(
    id,
    [...progress.messages, { role: 'user', content: answers }],
    calls
  )
  return 'next'
}

/** Ends a turn whose steps broke, deleting what batches it left at Anthropic; what a call held stays spent. */
export const abandonBatched = async (
  ports: CoachPorts,
  id: string
): Promise<CoachOutcome> => {
  for (const batchId of await ports.batches.of(id))
    await deleteBatch(ports, batchId).catch(ports.failed)
  const progress = await ports.turns.progress(id)
  return progress === null
    ? settledAs(ports, id)
    : settle(ports, id, progress, 'failed')
}

/**
 * Deletes every batch the Coach sent for the Athlete at Anthropic, as
 * deleting their account does; false while one still runs, which it cancels
 * so a later try can delete it.
 */
export const deleteBatches = async (
  ports: Pick<CoachPorts, 'claude' | 'batches'>
): Promise<boolean> => {
  let all = true
  for (const id of await ports.batches.of())
    if (!(await deleteBatch(ports, id))) all = false
  return all
}

const deleteBatch = async (
  { claude, batches }: Pick<CoachPorts, 'claude' | 'batches'>,
  id: string
): Promise<boolean> => {
  try {
    const batch = await claude.beta.messages.batches.retrieve(id)
    // Anthropic deletes only a batch that ended, so one still running is cancelled first.
    if (batch.processing_status !== 'ended') {
      if (batch.processing_status === 'in_progress')
        await claude.beta.messages.batches.cancel(id)
      return false
    }
    await claude.beta.messages.batches.delete(id)
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error
  }
  await batches.forget(id)
  return true
}

// A batch that could not be deleted stays recorded, so deleting the account tries again.
const forget = (ports: CoachPorts, batchId: string) =>
  deleteBatch(ports, batchId).then(
    () => undefined,
    (error: unknown) => ports.failed(error)
  )

const settledAs = async (
  ports: CoachPorts,
  id: string
): Promise<CoachOutcome> => (await ports.turns.find(id))?.outcome ?? 'failed'

const settle = async (
  ports: CoachPorts,
  id: string,
  progress: Progress,
  outcome: CoachOutcome,
  answer = ''
): Promise<CoachOutcome> => {
  await ports.turns.finish(
    { id, startedAt: progress.startedAt },
    {
      answer,
      outcome,
      // An unfinished turn keeps only the question, and what it drafted, as askCoach keeps it.
      messages:
        outcome === 'answered'
          ? progress.messages
          : [unfinished(progress.question, progress.toolCalls)],
      toolCalls: progress.toolCalls,
    }
  )
  return outcome
}

// Raised once the turn drafted, as askCoach raises it for the rest of the turn.
const effortOf = (calls: readonly ToolCall[]) =>
  calls.some(({ name }) => DRAFTING.has(name)) ? EFFORT.drafting : EFFORT.start

// Only its API fields, as the SDK's tool runner sends a tool.
const definitionOf = (tool: BetaRunnableTool): BetaToolUnion => {
  const fields: object =
    'toJSON' in tool && typeof tool.toJSON === 'function' ? tool.toJSON() : tool
  const keys: readonly string[] = BETA_CLIENT_TOOL_UNION_KEYS
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => keys.includes(key))
  ) as BetaToolUnion
}

// As askCoach sends a call, but whole rather than streamed, and with the hour-long cache.
const requestOf = (
  tools: readonly BetaRunnableTool[],
  { messages, toolCalls }: Progress,
  call: number
): MessageCreateParamsNonStreaming => ({
  model: COACH_MODEL,
  max_tokens: MAX_TOKENS,
  system: [{ type: 'text', text: INSTRUCTIONS, cache_control: HOUR_CACHE }],
  cache_control: HOUR_CACHE,
  thinking: {
    type: 'adaptive',
    block_binding: { prefix_mismatch_behavior: 'drop_block' },
  },
  output_config: { effort: effortOf(toolCalls) },
  tools: tools.map(definitionOf),
  messages: [...messages],
  // The last call answers from what the Coach has read.
  ...(call >= MAX_CALLS ? { tool_choice: { type: 'none' } } : {}),
})

/*
 * Read by path, through the gateway: the SDK's own `results` follows the
 * batch's `results_url`, which points at Anthropic itself, where TrainWise
 * holds no key.
 */
const resultOf = async (
  { claude }: Pick<CoachPorts, 'claude'>,
  batchId: string,
  customId: string
): Promise<BetaMessageBatchIndividualResponse['result']> => {
  const response = await claude
    .get(`/v1/messages/batches/${batchId}/results`, {
      headers: { Accept: 'application/binary' },
    })
    .asResponse()
  const results = (await response.text())
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as BetaMessageBatchIndividualResponse)
  const result = results.find(({ custom_id }) => custom_id === customId)
  if (result === undefined)
    throw new Error('A batch has no result for its turn.')
  return result.result
}

const textOf = (message: BetaMessageParam | undefined): string =>
  message?.content === undefined || typeof message.content === 'string'
    ? ''
    : message.content
        .flatMap((block) =>
          block.type === 'text' && block.text.trim() !== ''
            ? [block.text.trim()]
            : []
        )
        .join('\n\n')

// The last text the Coach wrote before a tool call in this turn.
const noted = (messages: readonly BetaMessageParam[]): string =>
  messages
    .filter(({ role }) => role === 'assistant')
    .map(textOf)
    .findLast((text) => text !== '') ?? ''
