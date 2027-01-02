import type { Middleware } from '@anthropic-ai/sdk'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import { ToolError } from '@anthropic-ai/sdk/lib/tools/ToolError'
import type {
  BetaMessage,
  BetaMessageParam,
  BetaRawContentBlockDelta,
} from '@anthropic-ai/sdk/resources/beta'
import type {
  AskCoach,
  CoachEnding,
  CoachEvent,
  CoachOutcome,
  CoachTool,
} from '@repo/contracts'
import { z } from 'zod'

import { clearedToolUses, CLEARING_BETA, clearing } from '../domain/history'
import { INSTRUCTIONS, MAX_CALLS, turnNote } from '../domain/instructions'
import {
  type Called,
  CHARS_PER_TOKEN,
  COACH_MODEL,
  costOf,
  crossesAlert,
  isCoachModel,
  monthStartOf,
  mostOf,
  nearCapOf,
  resumesOn,
  UnpricedModel,
} from '../domain/spend'
import type { CoachPorts, Emit, ToolCall, Turn, TurnUse } from './ports'

// Low to read and explain; high once the Coach drafts a change, where explaining it well matters more.
export const EFFORT = { start: 'low', drafting: 'high' } as const

/** The beta that lets a request drop a thinking block bound to a different request, rather than fail. */
export const THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01'

// The tools that change something outside the turn, which a turn that ends early must still remember.
export const DRAFTING: ReadonlySet<string> = new Set<CoachTool>([
  'propose_workout_option',
  'propose_exercise_change',
  'propose_scenario',
  'report_pain',
  'draft_time_off',
])

// A chat answer fits well inside it, and it bounds what one call can cost.
export const MAX_TOKENS = 16_000

// Longer than any turn takes, so an unanswered turn older than this died with its request.
const STALE_MS = 10 * 60_000

// Far longer than a chat answer takes, so only a call that stalled is cut off.
export const CALL_TIMEOUT_MS = 3 * 60_000

// Well under STALE_MS, so a turn always settles before another request may take it over; CACHE_GONE_MS counts on it.
export const TURN_DEADLINE_MS = 6 * 60_000

// Keeping the turn is a few short writes, so one that takes this long is stuck.
const FINISH_TIMEOUT_MS = 30_000

// How long a turn cut off waits for a tool already running, such as one drafting a Proposal, so the turn remembers what it did.
const TOOLS_SETTLE_MS = 10_000

const rejectAfter = (ms: number, error: () => Error) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(error()), ms)
  })
  return { expired, clear: () => clearTimeout(timer) }
}

/** Whether a message calls the model when it is sent: it was never started, or the request answering it died. */
export const startsAnew = (
  kept: Pick<Turn, 'outcome' | 'startedAt'> | null,
  now: Date
): boolean =>
  kept === null || (kept.outcome === null && kept.startedAt < staleBefore(now))

const staleBefore = (now: Date) => new Date(now.getTime() - STALE_MS)

/** A message to the Coach: the Athlete's, or TrainWise's asking it to prepare a Proposal for an Insight or write a Workout Review of an Activity. */
export type Asked = AskCoach & {
  readonly insightId?: string
  readonly activityId?: string
}

/**
 * Answers one message from the Athlete, sending the answer through `emit`
 * once written, with each tool as the Coach uses it. The answer is what the
 * Coach writes after its last tool call. The Spend Cap is checked before
 * every call to the model, and past it the Coach says so instead of calling
 * it; a turn TrainWise asked for stops where the cap is near instead. The
 * message and the answer, with every tool call, are kept; a message
 * already answered is sent back as it was kept, so sending it again never
 * asks the model twice. One the Athlete stops calls the model no more and is
 * kept unanswered, which its stream says as `failed`.
 */
export const askCoach = async (
  ports: CoachPorts,
  ask: Asked,
  emit: Emit
): Promise<CoachEnding | 'stopped'> => {
  // Unasked, the Coach leaves the rest of the month's spend for the Athlete's own questions.
  const unasked = ask.insightId !== undefined || ask.activityId !== undefined
  emit({ type: 'working' })
  const now = ports.now()
  const kept = await ports.turns.find(ask.id)
  if (kept?.outcome != null) {
    if (kept.answer !== '') emit({ type: 'text', text: kept.answer })
    emit(ending(kept.outcome, kept.askedAt))
    return kept.outcome
  }
  let ended = false
  const streaming: Emit = (event) => {
    if (!ended) emit(event)
  }
  // This request's start, which only it may finish the turn with.
  const run = { id: ask.id, startedAt: now }
  const started =
    startsAnew(kept, now) &&
    (await ports.turns.start(
      {
        ...run,
        conversationId: ask.conversationId,
        question: ask.text,
        ...(ask.insightId === undefined ? {} : { insightId: ask.insightId }),
        ...(ask.activityId === undefined ? {} : { activityId: ask.activityId }),
      },
      staleBefore(now)
    ))
  if (!started) {
    emit({ type: 'done', outcome: 'answering' })
    return 'answering'
  }
  // Elapsed time, on the runtime's own clock.
  const startedMs = Date.now()
  const use = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    micros: 0,
  }
  let effort: TurnUse['effort'] = EFFORT.start
  const monthStart = monthStartOf(now)
  let spend = await ports.turns.spendSince(monthStart)
  const pastCap = () =>
    spend.spentMicros >=
    (unasked ? nearCapOf(spend.capMicros) : spend.capMicros)
  const count = async (called: Called) => {
    if (!isCoachModel(called.model))
      ports.failed(new UnpricedModel(called.model))
    const cost = costOf(called)
    use.calls += 1
    use.inputTokens += called.usage.input_tokens
    use.outputTokens += called.usage.output_tokens
    use.cacheReadTokens += called.usage.cache_read_input_tokens ?? 0
    use.cacheWriteTokens += called.usage.cache_creation_input_tokens ?? 0
    use.micros += cost
    await ports.turns.spend(ask.id, cost)
    // Read again rather than added up here, so a message answered alongside counts too.
    const before = spend.spentMicros
    spend = await ports.turns.spendSince(monthStart)
    if (crossesAlert(before, spend)) ports.nearCap()
  }
  // The call being streamed, until what it used is counted.
  let open: { readonly currentMessage: Called | undefined } | undefined
  // What that call has streamed, since its output tokens are reported only once it ends.
  let streamed = 0
  const question: BetaMessageParam = { role: 'user', content: ask.text }
  const toolCalls: ToolCall[] = []
  // The tool runs not yet finished, which a turn cut off waits on before it is kept.
  const running = new Set<Promise<unknown>>()
  let answer = ''
  let outcome: CoachOutcome = 'answered'
  let messages: BetaMessageParam[] = []
  const deadline = startedMs + TURN_DEADLINE_MS
  let timedOut = false
  // Once the Athlete stopped the turn, as the database says before each call and as it settles.
  let stopped = false
  // Ends the wait for the turn at the deadline, wherever it is; a tool already running goes on, and is waited on briefly after.
  const stop = new AbortController()
  const turnDeadline = rejectAfter(TURN_DEADLINE_MS, () => {
    timedOut = true
    stop.abort()
    return new Error('The turn ran past its deadline.')
  })
  // Held before each call is sent, until it ends, so a call the runtime cancels mid-way still counts; written mid-stream instead, the write hung in workerd.
  const holding: Middleware = async (request, next) => {
    const sent = typeof request.body === 'string' ? request.body.length : 0
    if (!(await ports.turns.hold(ask.id, mostOf(MAX_TOKENS, sent)))) {
      stopped = true
      stop.abort()
      throw new Error('The Athlete stopped the turn.')
    }
    return next(request)
  }
  const work = async () => {
    if (pastCap()) outcome = 'over cap'
    else {
      const earlier = await ports.turns.history(ask.conversationId)
      const history = earlier.flatMap((turn) => turn.messages)
      const asked: BetaMessageParam[] = [
        question,
        // After the Athlete's words, so the cached prefix holds every earlier turn.
        { role: 'system', content: turnNote(await ports.today(), spend) },
      ]
      // Fixed for the whole turn, so each call clears the same old tool answers and the cache holds.
      const cleared = clearedToolUses(earlier, now)
      const tools = ports
        .tools(streaming, () => toolCalls)
        .map((tool) => recorded(tool, toolCalls, running, streaming, ports))
      const runner = ports.claude
        .withOptions({ middleware: [...ports.claude.middleware, holding] })
        .beta.messages.toolRunner(
          {
            model: COACH_MODEL,
            max_tokens: MAX_TOKENS,
            max_iterations: MAX_CALLS,
            stream: true,
            // The whole Conversation every time, from what TrainWise keeps, rather than one the API holds.
            thread: false,
            system: [
              {
                type: 'text',
                text: INSTRUCTIONS,
                cache_control: { type: 'ephemeral' },
              },
            ],
            cache_control: { type: 'ephemeral' },
            // A thinking block is bound to the request it came from, so one from before a deploy changed the tools or instructions is dropped rather than failing the turn.
            thinking: {
              type: 'adaptive',
              block_binding: { prefix_mismatch_behavior: 'drop_block' },
            },
            output_config: { effort: EFFORT.start },
            // No `fallbacks`: Opus 5.5 falls back only to models the Coach never runs on, so a refusal ends the turn.
            tools,
            messages: [...history, ...asked],
            betas:
              cleared > 0
                ? [THINKING_BINDING_BETA, CLEARING_BETA]
                : [THINKING_BINDING_BETA],
            ...(cleared > 0
              ? { context_management: clearing(history, cleared) }
              : {}),
          },
          { signal: stop.signal }
        )
      let unanswered = false
      let calls = 0
      // The last text written before a tool call, the answer only when the last call writes none.
      let noted = ''
      for await (const stream of runner) {
        if (stop.signal.aborted) break
        open = stream
        streamed = 0
        calls += 1
        // Each call stops at its own timeout or the turn's deadline, whichever comes first.
        const timer = setTimeout(
          () => {
            timedOut = true
            stream.abort()
          },
          Math.min(CALL_TIMEOUT_MS, deadline - Date.now())
        )
        let message
        try {
          for await (const event of stream) {
            if (event.type === 'content_block_delta')
              streamed += lengthOf(event.delta)
          }
          message = await stream.finalMessage()
        } finally {
          clearTimeout(timer)
        }
        open = undefined
        await count(message)
        const called = message.content.flatMap((block) =>
          block.type === 'tool_use' ? [block.name] : []
        )
        unanswered = called.length > 0
        const written = message.content
          .flatMap((block) =>
            block.type === 'text' && block.text.trim() !== ''
              ? [block.text.trim()]
              : []
          )
          .join('\n\n')
        const short = stoppedShort(message)
        if (short !== undefined) {
          outcome = short
          break
        }
        // Held until the call ends with no tool call, so notes written before a tool stay in the history and never reach the phone.
        if (unanswered) {
          if (written !== '') noted = written
        } else {
          // An empty last word falls back to the last text before a tool, so an answered turn always says something.
          answer = written === '' ? noted : written
          if (answer !== '') streaming({ type: 'text', text: answer })
        }
        if (unanswered && pastCap()) {
          outcome = 'over cap'
          break
        }
        const drafting = called.some((name) => DRAFTING.has(name))
        if (drafting) effort = EFFORT.drafting
        // The next call is the last, so it answers from what the Coach has read rather than paying for reads it could not use.
        const last = unanswered && calls === MAX_CALLS - 1
        if (drafting || last || (unanswered && cleared > 0))
          // The reply goes in too: params hold it only once the next call is sent, and the runner answers the last message's tool calls.
          runner.setMessagesParams((params) => {
            const replied: BetaMessageParam[] = [
              ...params.messages,
              { role: 'assistant', content: message.content },
            ]
            return {
              ...params,
              messages: replied,
              ...(drafting
                ? { output_config: { effort: EFFORT.drafting } }
                : {}),
              ...(last ? { tool_choice: { type: 'none' } } : {}),
              // The turn's own tool answers are kept as they come.
              ...(cleared > 0
                ? { context_management: clearing(replied, cleared) }
                : {}),
            }
          })
      }
      // Still using tools when the calls ran out, or a last word with nothing to fall back on: there is no answer to keep.
      if (outcome === 'answered' && (unanswered || answer === ''))
        outcome = 'failed'
      if (outcome === 'answered')
        messages = [
          ...asked,
          ...runner.params.messages.slice(history.length + 2),
        ]
    }
  }
  const working = work()
  // Settled however it ends, since the race may leave it running.
  working.catch(() => {})
  let broke = false
  try {
    await Promise.race([working, turnDeadline.expired])
  } catch (error) {
    if (!stopped) ports.failed(timedOut ? new CoachTimedOut(error) : error)
    outcome = 'failed'
    broke = true
  } finally {
    turnDeadline.clear()
  }
  const settle = async () => {
    // Cutting a turn off stops its calls, not a tool already running, so one drafting a Proposal is given a moment to finish and be remembered.
    if (broke && running.size > 0)
      await Promise.race([
        Promise.allSettled(running),
        new Promise((resolve) => setTimeout(resolve, TOOLS_SETTLE_MS)),
      ])
    // Anthropic bills what a call used before it broke off, and nothing for one that never started.
    const seen = open?.currentMessage
    if (broke && open !== undefined)
      await (
        seen === undefined
          ? ports.turns.spend(ask.id, 0)
          : count({
              model: seen.model,
              usage: {
                ...seen.usage,
                output_tokens: Math.max(
                  seen.usage.output_tokens,
                  Math.ceil(streamed / CHARS_PER_TOKEN)
                ),
              },
            })
      ).catch(ports.failed)
    // A request whose turn another took over, after it seemed to have died, leaves it to that one.
    // An unfinished turn keeps only the question, and what it drafted, so the Conversation stays one the API accepts.
    const unanswered = {
      answer: '',
      messages: [unfinished(ask.text, toolCalls)],
      toolCalls,
    }
    const settled = await ports.turns.finish(
      run,
      outcome === 'answered'
        ? { answer, outcome, messages, toolCalls }
        : { ...unanswered, answer, outcome }
    )
    if (settled) return
    // Stopped while its last call ran, so the answer nobody waited for is not kept.
    stopped = true
    outcome = 'failed'
    await ports.turns.finish(run, { ...unanswered, outcome })
  }
  const finishing = rejectAfter(
    FINISH_TIMEOUT_MS,
    () => new Error('Keeping the turn took too long.')
  )
  await Promise.race([finishing.expired, settle()]).finally(() => {
    finishing.clear()
    ports.used({
      ...use,
      outcome: stopped ? 'stopped' : outcome,
      effort,
      ms: Date.now() - startedMs,
    })
  })
  // Nothing a tool still running says reaches the phone after the turn's end.
  ended = true
  emit(ending(outcome, now))
  return stopped ? 'stopped' : outcome
}

/**
 * How the turn ends when the model stopped before it finished, or undefined
 * when it finished. Nothing it wrote is sent or kept, since safety advice
 * comes last and is what a cut-off answer loses, and no tool is run, since an
 * input cut off may still parse.
 */
export const stoppedShort = ({
  stop_reason,
  content,
}: Pick<BetaMessage, 'stop_reason' | 'content'>):
  | 'declined'
  | 'failed'
  | undefined => {
  if (stop_reason === 'refusal') return 'declined'
  const finished = content.some(({ type }) => type === 'tool_use')
    ? 'tool_use'
    : 'end_turn'
  return stop_reason === finished ? undefined : 'failed'
}

const lengthOf = (delta: BetaRawContentBlockDelta): number =>
  delta.type === 'text_delta'
    ? delta.text.length
    : delta.type === 'thinking_delta'
      ? delta.thinking.length
      : delta.type === 'input_json_delta'
        ? delta.partial_json.length
        : 0

const ending = (outcome: CoachOutcome, askedAt: Date): CoachEvent =>
  outcome === 'over cap'
    ? { type: 'done', outcome, resumesOn: resumesOn(askedAt) }
    : { type: 'done', outcome }

// The question, and a note of anything the turn drafted before it stopped, so a later turn knows.
export const unfinished = (
  question: string,
  calls: readonly ToolCall[]
): BetaMessageParam => {
  const drafted = calls.filter(({ name }) => DRAFTING.has(name))
  if (drafted.length === 0) return { role: 'user', content: question }
  return {
    role: 'user',
    content: [
      { type: 'text', text: question },
      {
        type: 'text',
        text: `TrainWise note: this message was not answered, but before it stopped the Coach called ${drafted
          .map(
            ({ name, result }) => `${name}, which returned ${String(result)}`
          )
          .join('; ')}.`,
      },
    ],
  }
}

/** A call to the model ran past its timeout or the turn's deadline, so the turn ended failed. */
export class CoachTimedOut extends Error {
  override name = 'CoachTimedOut'
  constructor(cause: unknown) {
    super('A call to the model took too long.', { cause })
  }
}

/** A tool the Coach called broke on TrainWise's side, as opposed to refusing what the model asked of it. */
export class ToolFailed extends Error {
  override name = 'ToolFailed'
  constructor(
    readonly tool: string,
    cause: unknown
  ) {
    super(`The ${tool} tool failed.`, { cause })
  }
}

// Each call kept with its answer, and shown to the Athlete while it runs.
export const recorded = (
  tool: BetaRunnableTool,
  calls: ToolCall[],
  running: Set<Promise<unknown>>,
  emit: Emit,
  { failed, rejected }: Pick<CoachPorts, 'failed' | 'rejected'>
): BetaRunnableTool => ({
  ...tool,
  // Parsed in `run` instead, so an input the tool cannot take is kept with the turn.
  parse: (input) => input,
  run: async (input, context) => {
    emit({ type: 'tool', name: tool.name as CoachTool })
    let args: unknown
    try {
      args = tool.parse(input)
    } catch (error) {
      if (!(error instanceof z.ZodError)) throw error
      // What was wrong, and no more, so the model can ask again.
      rejected(
        tool.name,
        error.issues.map(({ path }) => path.join('.'))
      )
      const why = `This input was not accepted:\n${z.prettifyError(error)}`
      calls.push({ name: tool.name, input, result: why })
      throw new ToolError(why)
    }
    const run = Promise.resolve(tool.run(args, context))
    running.add(run)
    try {
      const result = await run
      calls.push({ name: tool.name, input, result })
      return result
    } catch (error) {
      // A fault's message can hold SQL, so the model only hears that it failed.
      failed(new ToolFailed(tool.name, error))
      calls.push({ name: tool.name, input, result: 'failed' })
      throw new ToolError('This could not be read just now.')
    } finally {
      running.delete(run)
    }
  },
})
