import { APIConnectionError, APIError, NotFoundError } from '@anthropic-ai/sdk'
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
  BatchSend,
  CoachDrafted,
  CoachPorts,
  Progress,
  SentBatch,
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

// A send is one try of at most a minute, never retried by the SDK, which sends again with no idempotency key; the Workflow's step tries again instead, and lostBatch finds what a lost answer made.
const CREATE = { maxRetries: 0, timeout: 60_000 } as const

// Well past a send's worst case, CREATE's one minute, so a send recorded more recently may still reach Anthropic.
const SENDING_MS = 5 * 60_000

const UNDECIDED = Symbol('undecided')

// Clocks differ, so a lost batch is looked for among those Anthropic made from a minute before its send was recorded until a minute after it could still have been made.
const CLOCK_SKEW_MS = 60_000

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
 * holds the most it may cost against the Spend Cap until it is read. The
 * send is recorded first, so a step sent again finds the batch it sent, even
 * one whose answer was lost. Ends the turn `over cap` instead once the
 * month's spend reached the near-cap line.
 */
export const sendBatched = async (
  ports: CoachPorts,
  id: string,
  { call, attempt }: { readonly call: number; readonly attempt: number }
): Promise<
  { readonly batchId: string } | { readonly outcome: CoachOutcome }
> => {
  const send: BatchSend = { turnId: id, call, attempt }
  const before = await ports.batches.sent(send)
  if (typeof before?.id === 'string') return { batchId: before.id }
  const progress = await ports.turns.progress(id)
  if (progress === null) return { outcome: await settledAs(ports, id) }
  if (before !== undefined) {
    // An earlier try lost Anthropic's answer, so the batch it may have made is looked for before another is sent.
    const lost = await lostBatch(ports, before)
    if (lost === UNDECIDED) throw new BatchSendUnknown()
    if (lost !== null) {
      await keepOrDiscard(ports, send, lost)
      return { batchId: lost }
    }
  }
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
  await ports.batches.sending(send)
  let batchId: string
  try {
    ;({ id: batchId } = await ports.claude.beta.messages.batches.create(
      {
        requests: [{ custom_id: customIdOf(send), params }],
        betas: [THINKING_BINDING_BETA],
      },
      CREATE
    ))
  } catch (error) {
    // Only a send Anthropic refused is known to have made no batch; any other keeps its record and its hold.
    if (refused(error)) {
      await ports.batches.forget(send)
      await ports.turns.spend(id, 0)
    }
    throw error
  }
  await keepOrDiscard(ports, send, batchId)
  return { batchId }
}

/*
 * Records the batch a send made; once its record is gone, as erasing the
 * account removes it, nothing would ever delete the batch, so it is
 * cancelled and deleted at once, and the step ends there.
 */
const keepOrDiscard = async (
  ports: CoachPorts,
  send: BatchSend,
  batchId: string
): Promise<void> => {
  let kept: boolean
  try {
    kept = await ports.batches.keep(send, batchId)
  } catch (error) {
    if (!(error instanceof AthleteGone)) throw error
    kept = false
  }
  if (kept) return
  await discard(ports, batchId)
  throw new AthleteGone()
}

// Cancelling ends a batch within moments, after which Anthropic deletes it.
const discard = async (ports: CoachPorts, batchId: string) => {
  const { batches } = ports.claude.beta.messages
  try {
    if ((await batches.retrieve(batchId)).processing_status === 'in_progress')
      await batches.cancel(batchId)
    for (let check = 0; check < DISCARD_CHECKS; check += 1) {
      if ((await batches.retrieve(batchId)).processing_status === 'ended') {
        await batches.delete(batchId)
        return
      }
      await new Promise((done) => setTimeout(done, 1000))
    }
    ports.failed(new BatchesLeft())
  } catch (error) {
    if (!(error instanceof NotFoundError)) ports.failed(error)
  }
}

const DISCARD_CHECKS = 30

/** Whether a batch has ended, so its result can be read. */
export const batchEnded = async (
  { claude }: Pick<CoachPorts, 'claude'>,
  batchId: string
): Promise<boolean> =>
  (await claude.beta.messages.batches.retrieve(batchId)).processing_status ===
  'ended'

/**
 * Reads the result of call `call`, its `attempt` at it, and keeps the
 * Coach's reply with what it cost at batch prices, in one write, so a step
 * run again neither counts nor keeps it twice. A call that
 * expired or broke on Anthropic's side cost nothing and is sent `again`; a
 * reply with tool calls asks for its `tools` to be answered; any other
 * settles the turn as askCoach would.
 */
export const collectBatched = async (
  ports: CoachPorts,
  id: string,
  {
    call,
    attempt,
    batchId,
  }: {
    readonly call: number
    readonly attempt: number
    readonly batchId: string
  }
): Promise<{ readonly next: Collected; readonly use?: CallUse }> => {
  const progress = await ports.turns.progress(id)
  if (progress === null) return { next: await settledAs(ports, id) }
  const result = await resultOf(
    ports,
    batchId,
    customIdOf({ turnId: id, call, attempt })
  )
  if (result.type !== 'succeeded') {
    await ports.turns.spend(id, 0)
    const again =
      result.type === 'expired' ||
      (result.type === 'errored' &&
        result.error.error.type !== 'invalid_request_error')
    return {
      next: again ? 'again' : await settle(ports, id, progress, 'failed'),
    }
  }
  const { message } = result
  // Kept already by a step that broke off after it.
  const read = progress.messages.at(-1)?.role === 'assistant'
  if (!read) {
    if (!isCoachModel(message.model))
      ports.failed(new UnpricedModel(message.model))
    const cost = costOf({
      model: message.model,
      usage: message.usage,
      batch: true,
    })
    await ports.turns.reply(
      id,
      [...progress.messages, { role: 'assistant', content: message.content }],
      cost
    )
    const spent = await ports.turns.spentSince(monthStartOf(ports.now()))
    if (crossesAlert(spent - cost, spent)) ports.nearCap()
  }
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
 * records it and kept as it ran, so a turn that breaks off later still
 * knows what it drafted, and keeps their answers for the next call;
 * `drafted` hears of each Proposal one drafts. A step run again after the
 * answers were kept runs nothing.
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
    await ports.turns.keep(id, progress.messages, calls)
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

/** Ends a turn whose steps broke, or that may not go on, `failed`; what a call held stays spent, and deleteBatches deletes its batches. */
export const abandonBatched = async (
  ports: CoachPorts,
  id: string
): Promise<CoachOutcome> => {
  const progress = await ports.turns.progress(id)
  return progress === null
    ? settledAs(ports, id)
    : settle(ports, id, progress, 'failed')
}

/** The first Proposal the turn's tool calls drafted, if any, as a drafting tool answers with it. */
export const draftedProposalOf = (
  calls: readonly ToolCall[]
): string | undefined => {
  for (const { name, result } of calls) {
    if (!DRAFTING.has(name) || typeof result !== 'string') continue
    try {
      const answer: unknown = JSON.parse(result)
      if (
        typeof answer === 'object' &&
        answer !== null &&
        'drafted' in answer &&
        answer.drafted === true &&
        'proposalId' in answer &&
        typeof answer.proposalId === 'string'
      )
        return answer.proposalId
    } catch {
      // A refusal in words drafted nothing.
    }
  }
  return undefined
}

/**
 * Deletes every batch the Coach sent for a turn, or for the Athlete, at
 * Anthropic, as a turn's end and deleting their account do. False while one
 * still runs, which it cancels so a later try can delete it, while a send
 * may still be on its way, or while Anthropic is unavailable.
 */
export const deleteBatches = async (
  ports: Pick<CoachPorts, 'claude' | 'batches' | 'now'>,
  turnId?: string
): Promise<boolean> => {
  let all = true
  try {
    for (const sent of await ports.batches.of(turnId))
      if (!(await deleteBatch(ports, sent))) all = false
  } catch (error) {
    if (!unavailable(error)) throw error
    return false
  }
  return all
}

const deleteBatch = async (
  ports: Pick<CoachPorts, 'claude' | 'batches' | 'now'>,
  sent: SentBatch
): Promise<boolean> => {
  const { claude, batches } = ports
  const id =
    sent.id ??
    // A send still on its way may yet make a batch.
    (ports.now().getTime() - sent.sentAt.getTime() < SENDING_MS
      ? UNDECIDED
      : await lostBatch(ports, sent))
  if (id === UNDECIDED) return false
  if (id !== null)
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
  await batches.forget(sent)
  return true
}

/*
 * The batch a send made though its answer was lost, found by its custom ID,
 * which only a batch that ended shows, among the batches of one request
 * Anthropic made while the send could have made one; UNDECIDED while one
 * of those still runs, null when none is it. Batches made at other times,
 * other Athletes' among them, are never waited on.
 */
const lostBatch = async (
  { claude }: Pick<CoachPorts, 'claude'>,
  sent: SentBatch
): Promise<string | null | typeof UNDECIDED> => {
  const customId = customIdOf(sent)
  const from = sent.sentAt.getTime() - CLOCK_SKEW_MS
  const until = sent.sentAt.getTime() + CREATE.timeout + CLOCK_SKEW_MS
  let running = false
  // Newest first, so it stops at the first made before the send.
  for await (const batch of claude.beta.messages.batches.list({ limit: 100 })) {
    const made = Date.parse(batch.created_at)
    if (made < from) break
    const { processing, succeeded, errored, canceled, expired } =
      batch.request_counts
    if (
      made > until ||
      processing + succeeded + errored + canceled + expired !== 1
    )
      continue
    if (batch.processing_status !== 'ended') {
      running = true
      continue
    }
    const results = await resultsOf({ claude }, batch.id).catch(
      (error: unknown) => {
        // Deleted meanwhile, which only its own send's record does.
        if (error instanceof NotFoundError) return []
        throw error
      }
    )
    if (results.some(({ custom_id }) => custom_id === customId)) return batch.id
  }
  return running ? UNDECIDED : null
}

// Unique to the send, so a batch is found by it, and its result matched to it, whatever other batches hold.
const customIdOf = ({ turnId, call, attempt }: BatchSend) =>
  `${turnId}-${call}-${attempt}`

// Anthropic answered that it took nothing, a 429 included; a timeout, a lost connection, a 408, a 409 or a fault on its side may follow a batch it made.
const refused = (error: unknown) =>
  error instanceof APIError &&
  error.status !== undefined &&
  error.status >= 400 &&
  error.status < 500 &&
  ![408, 409].includes(error.status)

// Worth trying again later: Anthropic busy, faulty or out of reach.
const unavailable = (error: unknown) =>
  error instanceof APIConnectionError ||
  (error instanceof APIError &&
    error.status !== undefined &&
    (error.status === 429 || error.status >= 500))

/** A send's answer was lost while a batch it may have made still runs, so the step tries again later. */
export class BatchSendUnknown extends Error {
  override name = 'BatchSendUnknown'
  constructor() {
    super('A batch sent may still be running, unrecorded.')
  }
}

/** The Athlete was erased while a step acted for them; a step that finds this ends the turn's Workflow. */
export class AthleteGone extends Error {
  override name = 'AthleteGone'
  constructor() {
    super('The Athlete is no longer there.')
  }
}

/** A turn's batches were still not deleted at Anthropic long after it ended; deleting the account deletes them. */
export class BatchesLeft extends Error {
  override name = 'BatchesLeft'
  constructor() {
    super('A turn left batches at Anthropic.')
  }
}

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
const resultsOf = async (
  { claude }: Pick<CoachPorts, 'claude'>,
  batchId: string
): Promise<BetaMessageBatchIndividualResponse[]> => {
  const response = await claude
    .get(`/v1/messages/batches/${batchId}/results`, {
      headers: { Accept: 'application/binary' },
    })
    .asResponse()
  return (await response.text())
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as BetaMessageBatchIndividualResponse)
}

const resultOf = async (
  ports: Pick<CoachPorts, 'claude'>,
  batchId: string,
  customId: string
): Promise<BetaMessageBatchIndividualResponse['result']> => {
  const result = (await resultsOf(ports, batchId)).find(
    ({ custom_id }) => custom_id === customId
  )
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
