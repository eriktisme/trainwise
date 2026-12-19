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
  LostSend,
  LostSends,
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

// A send is one try of at most a minute, never retried by the SDK, which sends again with no idempotency key and so could make a second batch.
const CREATE = { maxRetries: 0, timeout: 60_000 } as const

// Clocks differ, so a lost send's batch is looked for among those Anthropic made from a minute before it was recorded until a minute after it could still have been made.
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
 * send is recorded first, so a step sent again finds the batch it sent. One
 * whose answer was lost may have made a batch nobody can find yet, so it is
 * never sent again: the turn ends `failed`, its hold kept as spent, and the
 * hourly sweep deletes what it made, as sweepLostSends describes. Ends the
 * turn `over cap` instead once the month's spend reached the near-cap line.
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
    await ports.batches.lose(before, customIdOf(before))
    // Reported, or a gateway that keeps timing out would fail every prepared turn with only a log line.
    ports.failed(new SendLost())
    return { outcome: await settle(ports, id, progress, 'failed') }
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
      // A record left would read as a send whose answer was lost.
      await written(() => ports.batches.forget(send))
      await ports.turns.spend(id, 0)
    }
    throw error
  }
  // A record that went though the Athlete is still there leaves the turn no batch to read.
  if (!(await keepOrDiscard(ports, send, batchId)))
    return { outcome: await settle(ports, id, progress, 'failed') }
  return { batchId }
}

/*
 * Records the batch a send made, answering whether it could; once its
 * record is gone, as erasing the account removes it, nothing would ever
 * delete the batch, so it is cancelled and deleted at once.
 */
const keepOrDiscard = async (
  ports: CoachPorts,
  send: BatchSend,
  batchId: string
): Promise<boolean> => {
  try {
    if (await written(() => ports.batches.keep(send, batchId))) return true
  } catch (error) {
    await discard(ports, batchId)
    // Forgotten, so the step run again sends afresh rather than reading the send as lost; once the Athlete is gone there is nothing to forget.
    if (!(error instanceof AthleteGone))
      await written(() => ports.batches.forget(send))
    throw error
  }
  await discard(ports, batchId)
  return false
}

const WRITE_TRIES = 3

// Tried again at once, as a database blip can break it, since the step run again cannot tell what Anthropic made.
const written = async <T>(write: () => Promise<T>): Promise<T> => {
  for (let tries = 1; ; tries += 1) {
    try {
      return await write()
    } catch (error) {
      if (error instanceof AthleteGone || tries === WRITE_TRIES) throw error
      await new Promise((done) => setTimeout(done, 500 * tries))
    }
  }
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
): Promise<boolean> => {
  try {
    return (
      (await claude.beta.messages.batches.retrieve(batchId))
        .processing_status === 'ended'
    )
  } catch (error) {
    // Only erasing the account deletes a running turn's batch, which reading it next finds.
    if (error instanceof NotFoundError) return true
    throw error
  }
}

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
  const send: BatchSend = { turnId: id, call, attempt }
  let result: BetaMessageBatchIndividualResponse['result']
  try {
    result = await resultOf(ports, batchId, customIdOf(send))
  } catch (error) {
    if (!(error instanceof NotFoundError) || (await ports.batches.sent(send)))
      throw error
    // Erasing the account deleted the batch, then its record; reading the turn again ends the Workflow once the Athlete is gone too, and while erasing still waits on Anthropic the turn ends with the call counted as spent.
    const still = await ports.turns.progress(id)
    return {
      next:
        still === null
          ? await settledAs(ports, id)
          : await settle(ports, id, still, 'failed'),
    }
  }
  if (result.type !== 'succeeded') {
    await ports.turns.spend(id, 0)
    // Only erasing the account cancels a running turn's batch, which is no failure.
    if (result.type === 'canceled')
      return { next: await settle(ports, id, progress, 'failed') }
    const again =
      result.type === 'expired' ||
      (result.type === 'errored' &&
        result.error.error.type !== 'invalid_request_error')
    if (again && attempt < MOST_TRIES) return { next: 'again' }
    // Reported as a refused live call is, or a request Anthropic rejects would end every prepared turn with only a log line.
    ports.failed(
      new BatchFailed(
        result.type === 'errored'
          ? `errored, ${result.error.error.type}`
          : result.type
      )
    )
    return { next: await settle(ports, id, progress, 'failed') }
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
  const pastNearCap =
    (await ports.turns.spentSince(monthStartOf(ports.now()))) >= NEAR_CAP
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
  // As askCoach stops before its next call, so a turn past the line drafts nothing more.
  if (asked && pastNearCap)
    return { next: await settle(ports, id, kept, 'over cap'), use }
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
 * still runs, which it cancels so a later try can delete it, or while
 * Anthropic is unavailable. A send with no batch yet, on its way or lost,
 * is kept as a lost send, so nothing waits on it.
 */
export const deleteBatches = async (
  ports: Pick<CoachPorts, 'claude' | 'batches'>,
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
  { claude, batches }: Pick<CoachPorts, 'claude' | 'batches'>,
  sent: SentBatch
): Promise<boolean> => {
  if (sent.id === null) {
    // A send still on its way records its batch later, or finds its record gone and deletes the batch itself.
    await batches.lose(sent, customIdOf(sent))
    return true
  }
  try {
    const batch = await claude.beta.messages.batches.retrieve(sent.id)
    // Anthropic deletes only a batch that ended, so one still running is cancelled first.
    if (batch.processing_status !== 'ended') {
      if (batch.processing_status === 'in_progress')
        await claude.beta.messages.batches.cancel(sent.id)
      return false
    }
    await claude.beta.messages.batches.delete(sent.id)
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error
  }
  await batches.forget(sent)
  return true
}

/**
 * Deletes at Anthropic the batches that sends whose answer was lost made,
 * run hourly across Athletes; none of it holds up a turn or erasing an
 * account. Such a batch is told apart by its custom ID, which only a batch
 * that ended shows, among the batches of one request Anthropic made while
 * its send could have made one, so another's batch, even another stage's,
 * is never touched. A lost send is forgotten once its batch is deleted, or
 * once none that could be it still runs. Answers how many it forgot.
 */
export const sweepLostSends = async ({
  claude,
  lostSends,
  now,
}: Pick<CoachPorts, 'claude' | 'now'> & {
  readonly lostSends: LostSends
}): Promise<number> => {
  const lost = await lostSends.all()
  if (lost.length === 0) return 0
  const windowOf = ({ sentAt }: LostSend) => ({
    from: sentAt.getTime() - CLOCK_SKEW_MS,
    until: sentAt.getTime() + CREATE.timeout + CLOCK_SKEW_MS,
  })
  const from = Math.min(...lost.map((send) => windowOf(send).from))
  const undecided = new Set<string>()
  const deleted = new Set<string>()
  // Newest first, so it stops at the first made before every lost send.
  for await (const batch of claude.beta.messages.batches.list({ limit: 100 })) {
    const made = Date.parse(batch.created_at)
    if (made < from) break
    const { processing, succeeded, errored, canceled, expired } =
      batch.request_counts
    if (processing + succeeded + errored + canceled + expired !== 1) continue
    const could = lost.filter((send) => {
      const window = windowOf(send)
      return made >= window.from && made <= window.until
    })
    if (could.length === 0) continue
    if (batch.processing_status !== 'ended') {
      for (const { customId } of could) undecided.add(customId)
      continue
    }
    try {
      const ids = new Set(
        (
          await resultsOf({ claude }, batch.id).catch((error: unknown) => {
            // Deleted meanwhile.
            if (error instanceof NotFoundError) return []
            throw error
          })
        ).map(({ custom_id }) => custom_id)
      )
      const its = could.find(({ customId }) => ids.has(customId))
      if (its === undefined) continue
      await claude.beta.messages.batches.delete(batch.id).catch((error) => {
        if (!(error instanceof NotFoundError)) throw error
      })
      deleted.add(its.customId)
    } catch {
      // One batch Anthropic could not answer for leaves only the sends it could be undecided, for the next hour.
      for (const { customId } of could) undecided.add(customId)
    }
  }
  // A send whose batch is deleted, or whose window closed with none still running that could be its own, left nothing to delete.
  const done = lost
    .filter(
      (send) =>
        deleted.has(send.customId) ||
        (!undecided.has(send.customId) &&
          now().getTime() > windowOf(send).until)
    )
    .map(({ customId }) => customId)
  await lostSends.drop(done)
  return done.length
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

/** The Athlete was erased while a step acted for them; a step that finds this ends the turn's Workflow. */
export class AthleteGone extends Error {
  override name = 'AthleteGone'
  constructor() {
    super('The Athlete is no longer there.')
  }
}

/** How many times a call is sent while its batch expires or breaks on Anthropic's side, before the turn ends `failed`. */
export const MOST_TRIES = 3

/** A call's batch answered no reply, as `result` names, and the turn ended `failed`. */
export class BatchFailed extends Error {
  override name = 'BatchFailed'
  constructor(result: string) {
    super(`A prepared turn's batch ended ${result}.`)
  }
}

/** A send's answer was lost, so the turn ended `failed` with its hold kept, as the batch it may have made may cost. */
export class SendLost extends Error {
  override name = 'SendLost'
  constructor() {
    super("A prepared turn's send lost its answer.")
  }
}

/** Anthropic refused to delete the Coach's batches with `status`, such as a rotated gateway token's 401: TrainWise's fault, which no retry fixes until someone does. */
export class ClaudeRefused extends Error {
  override name = 'ClaudeRefused'
  readonly status: number
  constructor(status: number) {
    super("Anthropic refused to delete the Coach's batches.")
    this.status = status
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
