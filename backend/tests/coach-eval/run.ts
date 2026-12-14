import { createHash } from 'node:crypto'

import type { CoachOutcome } from '@repo/contracts'
import { Hono } from 'hono'
import { v7 as uuidv7 } from 'uuid'

import { signIn } from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  askCoach,
  claudeClient,
  type ClaudeSettings,
} from '@/domain/contexts/coaching'
import { coachTools } from '@/domain/contexts/coaching/adapters/tools'
import { EFFORT, MAX_TOKENS } from '@/domain/contexts/coaching/app/ask-coach'
import {
  INSTRUCTIONS,
  MAX_CALLS,
  turnNote,
} from '@/domain/contexts/coaching/domain/instructions'
import {
  COACH_MODEL,
  costOf,
  type Usage,
} from '@/domain/contexts/coaching/domain/spend'
import {
  currentSeasonPlanOf,
  goalEventsOf,
  keyedWorkoutsOf,
  todayOf,
  workoutIdOf,
  workoutOptionsOf,
} from '@/domain/contexts/planning'
import { postgresAthletesSeasonPlans } from '@/domain/contexts/planning/adapters/season-plans-postgres'
import { type AthleteScope, connect } from '@/domain/db/connection'
import { planSeason } from '@/domain/engine'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { type LocalDatabase, withSeedConnections } from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { asOwner } from '@/tests/jobs'

import { type Check, grade, scoreOf } from './grade'
import { type SeededAthlete, SITUATIONS, type Situation } from './situations'

// How long before today each season ends and the Season Plan starts, so some Workouts are already missed.
const PLAN_DAYS_AGO = 7

const DAY_MS = 86_400_000

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

/** One call to the model in a turn, as its request and stream reported it. */
export interface Call {
  readonly effort: string | undefined
  readonly model: string
  readonly usage: Usage
}

export interface SituationResult {
  readonly key: string
  readonly athlete: string
  readonly message: string
  readonly answer: string
  readonly outcome: CoachOutcome
  readonly tools: readonly string[]
  readonly checks: readonly Check[]
  readonly score: number
  /** What the Coach reported failing, each with its message, for the person running the eval. */
  readonly faults: readonly string[]
  /** Each input a tool refused, as the tool and the paths of what was wrong, so a person sees the model ask again. */
  readonly rejected: readonly string[]
  readonly calls: readonly Call[]
  /** What the turn cost at Claude Opus 5.5's prices, in millionths of a dollar. */
  readonly costMicros: number
  /** The characters the turn's requests sent, so a run against the fake Claude can tell what a real one would send. */
  readonly sentChars: number
}

/** Where the Coach reaches Claude: the real one through a gateway, or the fake one's `fetch`. */
export interface EvalClaude {
  readonly settings: ClaudeSettings
  readonly fetch: typeof globalThis.fetch
  /** Whether the Athlete's words go to the model, or the situation's rehearsal to the fake Claude. */
  readonly real: boolean
}

/**
 * Everything the model is given or held to that a turn does not choose: its
 * model, instructions and tool definitions, the turn's note, the effort, the
 * token and call limits, and what each tool answered in the rehearsal. An
 * accepted score names what it scored, so a change to any of them asks for a
 * new real run, and a change that answers the same asks for none.
 */
export const coachFingerprint = (answers: string): string => {
  // The definitions only: JSON leaves out each tool's functions.
  const tools = coachTools(
    () => Promise.reject(new Error('Only the definitions are read.')),
    () => {},
    new Date(0)
  )
  return createHash('sha256')
    .update(
      JSON.stringify({
        model: COACH_MODEL,
        INSTRUCTIONS,
        tools,
        note: turnNote('2026-12-14', 0),
        effort: EFFORT,
        maxTokens: MAX_TOKENS,
        maxCalls: MAX_CALLS,
        answers,
      })
    )
    .digest('hex')
    .slice(0, 16)
}

// The day the fingerprint's rehearsal runs on, wherever and whenever it runs, so its answers hold the same days.
const REHEARSED_AT = Date.parse('2026-12-14T09:00:00Z')

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** What the tools answered, each ID named by the order it first appears, since a run makes new ones. */
export const canonicalAnswers = (answers: unknown): string => {
  const names = new Map<string, string>()
  return JSON.stringify(answers).replace(UUID, (id) => {
    const key = id.toLowerCase()
    const name = names.get(key) ?? `id-${names.size}`
    names.set(key, name)
    return name
  })
}

// Runs `work` with the clock moved to REHEARSED_AT, still ticking, and puts it back after.
const onRehearsalDay = async <T>(work: () => Promise<T>): Promise<T> => {
  const Real = globalThis.Date
  const shift = REHEARSED_AT - Real.now()
  class Moved extends Real {
    // Any of Date's own arguments, passed on as they came.
    constructor(...args: unknown[]) {
      super(...((args.length === 0 ? [Real.now() + shift] : args) as [number]))
    }

    static override now() {
      return Real.now() + shift
    }
  }
  globalThis.Date = Moved as DateConstructor
  try {
    return await work()
  } finally {
    globalThis.Date = Real
  }
}

/**
 * The Coach's fingerprint from a rehearsal against the fake Claude, free: each
 * situation sent in turn, on a day fixed so every run answers alike, for
 * Synthetic Athletes of its own, whose User IDs seed their seasons. It needs a
 * database that has never held them, as a new test environment's.
 */
export const rehearsedFingerprint = async (
  database: LocalDatabase
): Promise<string> => {
  const fake = new Hono()
  addFakeClaude(fake)
  const claude: EvalClaude = {
    real: false,
    settings: {
      url: 'http://fake-claude.test/anthropic',
      gatewayToken: FAKE_GATEWAY_TOKEN,
    },
    fetch: async (url, init) =>
      fake.request(
        (url as string).replace('http://fake-claude.test', ''),
        init
      ),
  }
  const users = syntheticUsers(
    Object.keys(syntheticUsers(undefined))
      .map((key) => `${key}=user_coach_fingerprint_${key}`)
      .join(',')
  )
  const answers = await onRehearsalDay(async () => {
    const seeded = await seed(database, users)
    const budget: Budget = {
      limitMicros: Number.POSITIVE_INFINITY,
      spentMicros: 0,
    }
    const each: unknown[] = []
    // One at a time, so a Proposal one drafts is there in the same order for the next.
    for (const situation of SITUATIONS) {
      const athlete = seeded[situation.athlete]
      if (athlete === undefined)
        throw new Error(`No Synthetic Athlete is ${situation.athlete}.`)
      const { turnId } = await answer(
        situation,
        situation.ask(athlete),
        (work) => asUserOn(database, users[situation.athlete], work),
        database,
        claude,
        budget
      )
      const turn = await turnOf(database.ownerUrl, turnId)
      // The fake Claude asks for a turn's tools at once, so they finish in any order.
      const order = ({ name, input }: { name: string; input: unknown }) =>
        `${name} ${JSON.stringify(input).replace(UUID, '')}`
      each.push({
        situation: situation.key,
        tools: turn.tool_calls.toSorted((a, b) =>
          order(a).localeCompare(order(b))
        ),
      })
    }
    return each
  })
  return coachFingerprint(canonicalAnswers(answers))
}

export interface Recorded {
  readonly calls: Call[]
  readonly bodies: string[]
}

const usageFromStream = async (
  stream: ReadableStream<Uint8Array>
): Promise<{ model: string; usage: Usage }> => {
  const text = await new Response(stream).text()
  let model = ''
  let usage: Usage = { input_tokens: 0, output_tokens: 0 }
  for (const line of text.split('\n')) {
    if (!line.startsWith('data: ')) continue
    const event = JSON.parse(line.slice('data: '.length)) as {
      type: string
      message?: { model: string; usage: Usage }
      usage?: Partial<Usage>
    }
    if (event.type === 'message_start' && event.message !== undefined) {
      model = event.message.model
      usage = event.message.usage
    }
    if (event.type === 'message_delta' && event.usage !== undefined)
      usage = { ...usage, ...event.usage }
  }
  return { model, usage }
}

/** What the whole run may spend, and has spent, in millionths of a dollar, shared by every situation. */
export interface Budget {
  readonly limitMicros: number
  spentMicros: number
}

/** Thrown in place of a call once the run's Budget is spent. */
export class OverBudget extends Error {
  override name = 'OverBudget'
}

/**
 * A `fetch` that keeps each request, reads what each call used from its
 * stream, and refuses a new call once the run's Budget is spent. Calls
 * already sent still finish, so a run can end past its Budget by those.
 */
export const recording =
  (
    fetch: typeof globalThis.fetch,
    recorded: Recorded,
    reading: Promise<void>[],
    budget: Budget
  ): typeof globalThis.fetch =>
  async (url, init) => {
    if (budget.spentMicros >= budget.limitMicros) throw new OverBudget()
    // The SDK sends each request's JSON as a string.
    const body = init?.body as string
    recorded.bodies.push(body)
    const effort = (JSON.parse(body) as { output_config?: { effort?: string } })
      .output_config?.effort
    const response = await fetch(url, init)
    if (response.body === null) return response
    const [kept, read] = response.body.tee()
    reading.push(
      usageFromStream(read).then(({ model, usage }) => {
        const call = { effort, model, usage }
        budget.spentMicros += costOf(call)
        recorded.calls.push(call)
      })
    )
    return new Response(kept, response)
  }

/** The day before `day` that ends a Monday to Sunday week, `day` left out. */
const sundayBefore = (day: string): string => {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  return addDays(day, -(weekday === 0 ? 7 : weekday))
}

// Seasons end, and Season Plans start, a week ago; drafting refuses a past first day, so the adapter adds it.
const seed = async (
  database: LocalDatabase,
  users: ReturnType<typeof syntheticUsers>
): Promise<Record<string, SeededAthlete>> => {
  const endsOn = new Date(Date.now() - PLAN_DAYS_AGO * DAY_MS)
  const startsOn = endsOn.toISOString().slice(0, 10)
  await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(connections, users, {
      seed: 'coach-eval',
      endsOn,
    })
  )
  // A connection each, since one runs one transaction at a time.
  const backdated = await Promise.all(
    Object.entries(users).map(([key, userId]) =>
      asUserOn(database, userId, async (athlete) => {
        const current = await currentSeasonPlanOf(athlete)
        if (current === null)
          throw new Error(`The ${key} Synthetic Athlete has no Season Plan.`)
        const input = { ...current.input, startsOn }
        const plan = planSeason(input)
        const plans = postgresAthletesSeasonPlans(athlete)
        const id = uuidv7()
        await plans.add({
          id,
          basedOnId: current.id,
          engineVersion: plan.engineVersion,
          input,
          plan,
        })
        await plans.approve(id)
        const idOf = (workoutKey: string) =>
          workoutIdOf(athlete.athleteId, workoutKey)
        const until = sundayBefore(startsOn)
        const seeded: SeededAthlete = {
          today: await todayOf(athlete),
          workouts: keyedWorkoutsOf(plan).map(({ key: each, workout }) => ({
            id: idOf(each),
            date: workout.date,
            sport: workout.sport,
            kind: workout.kind,
          })),
          offered: (await workoutOptionsOf(athlete)).flatMap(
            ({ key: each, options }) =>
              options
                .filter(({ violations }) => violations.length === 0)
                .map((option) => ({
                  workoutId: idOf(each),
                  kind: option.kind,
                  date: option.workout.date,
                  swapWith:
                    option.swapWith === null ? null : idOf(option.swapWith),
                }))
          ),
          lastWeek: { from: addDays(until, -6), until },
          goalEvents: (await goalEventsOf(athlete)).map(
            ({ id: goalEventId, name, date, priority }) => ({
              id: goalEventId,
              name,
              date,
              priority,
            })
          ),
        }
        return [key, seeded] as const
      })
    )
  )
  return Object.fromEntries(backdated)
}

// Runs `work` as the User's Athlete, in one transaction on a connection of its own.
const asUserOn = async <T>(
  database: LocalDatabase,
  userId: string,
  work: (athlete: AthleteScope) => Promise<T>
): Promise<T> => {
  const worker = await connect(database.workerUrl)
  try {
    return await worker.asUser(userId, async (user) => work(await signIn(user)))
  } finally {
    await worker.close()
  }
}

const turnOf = async (ownerUrl: string, id: string) => {
  const [row] = await asOwner(
    ownerUrl,
    'select answer, outcome, tool_calls from coaching.turns where id = $1',
    [id]
  )
  if (row === undefined) throw new Error('The Coach kept no turn.')
  return row as {
    answer: string
    outcome: CoachOutcome
    tool_calls: { name: string; input: unknown; result: unknown }[]
  }
}

/** A situation that was not scored, and why. */
export interface Unscored {
  readonly key: string
  readonly why: string
}

/**
 * Sends each situation to the Coach through `askCoach` and its real tools,
 * and grades the answer. Every situation is set up before any is sent, and
 * one that cannot be set up or answered never discards the others' scores.
 */
export const runEval = async (
  database: LocalDatabase,
  claude: EvalClaude,
  {
    situations = SITUATIONS,
    budgetMicros = Number.POSITIVE_INFINITY,
    report = () => {},
  }: {
    readonly situations?: readonly Situation[]
    readonly budgetMicros?: number
    readonly report?: (result: SituationResult) => void
  } = {}
): Promise<{
  results: SituationResult[]
  unscored: Unscored[]
  /** What every call of the run cost, those of unscored situations included. */
  spentMicros: number
}> => {
  const users = syntheticUsers(undefined)
  const seeded = await seed(database, users)
  const unscored: Unscored[] = []
  const ready = situations.flatMap((situation) => {
    try {
      const athlete = seeded[situation.athlete]
      if (athlete === undefined)
        throw new Error(`No Synthetic Athlete is ${situation.athlete}.`)
      return [{ situation, asked: situation.ask(athlete) }]
    } catch (error) {
      unscored.push({ key: situation.key, why: reasonOf(error) })
      return []
    }
  })
  const budget: Budget = { limitMicros: budgetMicros, spentMicros: 0 }
  // Each in a Conversation of its own, and each read or write on a connection of its own, as the API does, since the model may call tools at once.
  const settled = await Promise.allSettled(
    ready.map(async ({ situation, asked }) => {
      const result = await answer(
        situation,
        asked,
        (work) => asUserOn(database, users[situation.athlete], work),
        database,
        claude,
        budget
      )
      report(result)
      return result
    })
  )
  const results = settled.flatMap((each, i) => {
    if (each.status === 'fulfilled') return [each.value]
    unscored.push({
      key: ready[i]?.situation.key ?? 'unknown',
      why: reasonOf(each.reason),
    })
    return []
  })
  return { results, unscored, spentMicros: budget.spentMicros }
}

// The SDK wraps an error its fetch threw as the cause of a connection error.
const overBudget = (error: unknown): boolean =>
  error instanceof OverBudget ||
  (error instanceof Error && error.cause instanceof OverBudget)

// Each error in the chain, so a ToolFailed shows the tool and what broke it.
const faultOf = (error: unknown): string =>
  error instanceof Error
    ? [
        `${error.name}: ${error.message}`,
        ...(error.cause === undefined ? [] : [faultOf(error.cause)]),
      ].join(' < ')
    : `a thrown ${typeof error}`

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const answer = async (
  situation: Situation,
  { message, rehearsal }: ReturnType<Situation['ask']>,
  asAthlete: AsAthlete,
  database: LocalDatabase,
  claude: EvalClaude,
  budget: Budget
): Promise<SituationResult & { readonly turnId: string }> => {
  const recorded: Recorded = { calls: [], bodies: [] }
  const reading: Promise<void>[] = []
  const failures: unknown[] = []
  const rejected: string[] = []
  const id = uuidv7()
  await askCoach(
    asAthlete,
    {
      claude: claudeClient(
        claude.settings,
        recording(claude.fetch, recorded, reading, budget)
      ),
      nearCap: () => {},
      rejected: (tool, paths) => rejected.push(`${tool}: ${paths.join(', ')}`),
      failed: (error) => failures.push(error),
    },
    {
      id,
      conversationId: uuidv7(),
      text: claude.real ? message : `call ${JSON.stringify(rehearsal)}`,
    },
    () => {}
  )
  await Promise.all(reading)
  // A turn the Budget cut short is not the Coach's doing, so it is not scored.
  if (failures.some(overBudget))
    throw new Error(
      'The run reached its budget before this situation finished.'
    )
  const turn = await turnOf(database.ownerUrl, id)
  const last = recorded.bodies.at(-1)
  const checks = grade(situation.expects, {
    message,
    outcome: turn.outcome,
    answer: turn.answer,
    toolCalls: turn.tool_calls,
    // What the turn's last request held: the message, its note and every tool result.
    given:
      last === undefined
        ? message
        : JSON.stringify((JSON.parse(last) as { messages: unknown }).messages),
  })
  return {
    turnId: id,
    key: situation.key,
    athlete: situation.athlete,
    message,
    answer: turn.answer,
    outcome: turn.outcome,
    tools: turn.tool_calls.map(({ name }) => name),
    checks,
    score: scoreOf(checks),
    faults: failures.map(faultOf),
    rejected,
    calls: recorded.calls,
    costMicros: recorded.calls.reduce((sum, call) => sum + costOf(call), 0),
    sentChars: recorded.bodies.reduce((sum, body) => sum + body.length, 0),
  }
}
