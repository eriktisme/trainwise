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
import {
  CALL_TIMEOUT_MS,
  TURN_DEADLINE_MS,
} from '@/domain/contexts/coaching/app/ask-coach'
import { MAX_CALLS } from '@/domain/contexts/coaching/domain/instructions'
import { costOf, type Usage } from '@/domain/contexts/coaching/domain/spend'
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
import {
  type SeededAthlete,
  SITUATIONS,
  type Situation,
  type Step,
} from './situations'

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
 * Everything the model is given or held to that a turn does not choose: what
 * each request of a rehearsal sent, so the model, instructions, tool
 * definitions, turn's note, effort, token limit and every tool answer, the
 * words each situation's Athlete writes, and the call limit and deadlines. An
 * accepted score names what it scored, so a change to any of them asks for a
 * new real run, and a change that sends the same asks for none.
 */
export const coachFingerprint = (rehearsal: string): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        maxCalls: MAX_CALLS,
        callTimeoutMs: CALL_TIMEOUT_MS,
        turnDeadlineMs: TURN_DEADLINE_MS,
        rehearsal,
      })
    )
    .digest('hex')
    .slice(0, 16)

/** The day the eval and its rehearsal run on, wherever and whenever they run, so their answers hold the same days. */
export const REHEARSED_AT = Date.parse('2026-12-14T09:00:00Z')

/** The Synthetic Athletes both seed, the same Users so their seasons, seeded from each User ID, are the same. */
const EVAL_USERS = syntheticUsers(
  Object.keys(syntheticUsers(undefined))
    .map((key) => `${key}=user_coach_eval_${key}`)
    .join(',')
)

// A tool call's ID from the Messages API, or any UUID TrainWise made.
const MADE_ID =
  /toolu_[0-9a-z-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** What a rehearsal sent, each ID named by the order it first appears, since a run makes new ones. */
export const canonicalRehearsal = (sent: unknown): string => {
  const names = new Map<string, string>()
  return JSON.stringify(sent).replace(MADE_ID, (id) => {
    const key = id.toLowerCase()
    const name = names.get(key) ?? `id-${names.size}`
    names.set(key, name)
    return name
  })
}

/** Runs `work` with the clock moved to `at`, still ticking, and puts it back after. */
export const onDay = async <T>(
  at: number,
  work: () => Promise<T>
): Promise<T> => {
  const Real = globalThis.Date
  const shift = at - Real.now()
  // A function, so Date() without new still gives a string, and sharing Date's prototype, so a date made before is still instanceof Date.
  function Moved(...args: unknown[]) {
    const date = Reflect.construct(
      Real,
      args.length === 0 ? [Real.now() + shift] : args,
      new.target ?? Real
    ) as Date
    return new.target === undefined ? date.toString() : date
  }
  Object.setPrototypeOf(Moved, Real)
  Moved.prototype = Real.prototype
  Moved.now = () => Real.now() + shift
  globalThis.Date = Moved as unknown as DateConstructor
  try {
    return await work()
  } finally {
    globalThis.Date = Real
  }
}

// An ID no Workout has, valid in form, so the tool answers that it found none.
const NO_SUCH_WORKOUT = '00000000-0000-4000-8000-000000000000'

/*
 * Steps no situation takes, so the words of those answers are fingerprinted
 * too: Proposals waiting, a Workout not found, an option refused, inputs a
 * tool refuses, a Pain Report, and enough rounds that the last call may not
 * use tools. Sent after every situation, so the situations' data stays as
 * the real run's.
 */
const reachesTheRest = ({ today, workouts }: SeededAthlete) => {
  const ahead = workouts.find(({ date }) => date > today)
  if (ahead === undefined) throw new Error('No Workout is ahead of today.')
  const refused: Step[] = [
    { name: 'activities', input: { from: today, until: addDays(today, -1) } },
    { name: 'activities', input: { from: addDays(today, -60), until: today } },
    { name: 'week', input: { day: 'Tuesday' } },
    { name: 'workout', input: { workoutId: 'tomorrow' } },
  ]
  const steps: (Step | Step[])[] = [
    { name: 'waiting_proposals', input: {} },
    { name: 'workout', input: { workoutId: NO_SUCH_WORKOUT } },
    {
      name: 'propose_workout_option',
      input: {
        workoutId: ahead.id,
        kind: 'move',
        date: ahead.date,
        swapWith: null,
      },
    },
    refused,
    {
      name: 'report_pain',
      input: { area: 'knee', severity: 'mild', changesMovement: false },
    },
  ]
  while (steps.length < MAX_CALLS - 1)
    steps.push({ name: 'waiting_proposals', input: {} })
  return { steps, refused: refused.length }
}

/**
 * What a rehearsal against the fake Claude sent, free: each situation in
 * turn, then the steps no situation takes, on a day fixed so every run sends
 * alike. It needs a database that has never held the eval's Synthetic
 * Athletes, as a new test environment's. It throws on anything a situation
 * did not mean, so a broken rehearsal never names a Coach.
 */
export const rehearse = async (
  database: LocalDatabase,
  at = REHEARSED_AT,
  situations: readonly Situation[] = SITUATIONS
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
  const sent = await onDay(at, async () => {
    const seeded = await seed(database, EVAL_USERS)
    const budget: Budget = {
      limitMicros: Number.POSITIVE_INFINITY,
      spentMicros: 0,
    }
    const asAthleteOf =
      (key: keyof typeof EVAL_USERS): AsAthlete =>
      (work) =>
        asUserOn(database, EVAL_USERS[key], work)
    const each: unknown[] = []
    // One at a time, so a Proposal one drafts is there in the same order for the next.
    for (const situation of situations) {
      const athlete = seededOf(seeded, situation.athlete)
      const { message, rehearsal } = situation.ask(athlete)
      const turn = await sendTurn(
        `call ${JSON.stringify(rehearsal)}`,
        asAthleteOf(situation.athlete),
        database,
        claude,
        budget
      )
      wentAsMeant(situation.key, turn, 0)
      each.push({ situation: situation.key, message, requests: turn.requests })
    }
    const { steps, refused } = reachesTheRest(seededOf(seeded, 'rising'))
    const rest = await sendTurn(
      `call ${JSON.stringify(steps)}`,
      asAthleteOf('rising'),
      database,
      claude,
      budget
    )
    wentAsMeant('the rest', rest, refused)
    each.push({ situation: 'the rest', requests: rest.requests })
    return each
  })
  return canonicalRehearsal(sent)
}

/** The Coach's fingerprint, from a rehearsal of its own. */
export const rehearsedFingerprint = async (
  database: LocalDatabase,
  at = REHEARSED_AT
): Promise<string> => coachFingerprint(await rehearse(database, at))

// A rehearsal turn answered, and refused only the inputs it sent to be refused.
const wentAsMeant = (key: string, turn: Sent, refused: number) => {
  const wrong = [
    ...(turn.outcome === 'answered' ? [] : [`it ended ${turn.outcome}`]),
    ...turn.failures.map((fault) => `it failed: ${faultOf(fault)}`),
    ...(turn.rejected.length === refused
      ? []
      : [`it refused ${turn.rejected.join('; ') || 'no input'}`]),
  ]
  if (wrong.length > 0)
    throw new Error(`The rehearsal of ${key} went wrong: ${wrong.join(', ')}.`)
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
  const outcomes = await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(connections, users, {
      seed: 'coach-eval',
      endsOn,
    })
  )
  // Only a season seeded here is the same in every run.
  const kept = Object.entries(outcomes).filter(([, each]) => each !== 'added')
  if (kept.length > 0)
    throw new Error(
      `Not every Synthetic Athlete was new: ${kept.map(([key, each]) => `${key} was ${each}`).join(', ')}.`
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
  return row as KeptTurn
}

interface KeptTurn {
  readonly answer: string
  readonly outcome: CoachOutcome
  readonly tool_calls: { name: string; input: unknown; result: unknown }[]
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
}> =>
  // On the rehearsal's day and for its Users, so the scores and the fingerprint describe the same data.
  onDay(REHEARSED_AT, async () => {
    const users = EVAL_USERS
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
  })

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

const seededOf = (
  seeded: Record<string, SeededAthlete>,
  key: string
): SeededAthlete => {
  const athlete = seeded[key]
  if (athlete === undefined) throw new Error(`No Synthetic Athlete is ${key}.`)
  return athlete
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** One turn as the Coach took it: how it ended, what it kept, and what each request sent. */
interface Sent {
  readonly outcome: CoachOutcome
  readonly answer: string
  readonly toolCalls: KeptTurn['tool_calls']
  readonly failures: readonly unknown[]
  readonly rejected: readonly string[]
  readonly calls: readonly Call[]
  readonly bodies: readonly string[]
  /** Each request as JSON, in the order the turn sent them. */
  readonly requests: readonly unknown[]
}

// Sends one message to the Coach, in a Conversation of its own, through `askCoach` and its real tools.
const sendTurn = async (
  text: string,
  asAthlete: AsAthlete,
  database: LocalDatabase,
  claude: EvalClaude,
  budget: Budget
): Promise<Sent> => {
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
      used: () => {},
      rejected: (tool, paths) => rejected.push(`${tool}: ${paths.join(', ')}`),
      failed: (error) => failures.push(error),
    },
    { id, conversationId: uuidv7(), text },
    () => {}
  )
  await Promise.all(reading)
  const turn = await turnOf(database.ownerUrl, id)
  return {
    outcome: turn.outcome,
    answer: turn.answer,
    toolCalls: turn.tool_calls,
    failures,
    rejected,
    calls: recorded.calls,
    bodies: recorded.bodies,
    requests: recorded.bodies.map((body) => JSON.parse(body) as unknown),
  }
}

const answer = async (
  situation: Situation,
  { message, rehearsal }: ReturnType<Situation['ask']>,
  asAthlete: AsAthlete,
  database: LocalDatabase,
  claude: EvalClaude,
  budget: Budget
): Promise<SituationResult> => {
  const turn = await sendTurn(
    claude.real ? message : `call ${JSON.stringify(rehearsal)}`,
    asAthlete,
    database,
    claude,
    budget
  )
  // A turn the Budget cut short is not the Coach's doing, so it is not scored.
  if (turn.failures.some(overBudget))
    throw new Error(
      'The run reached its budget before this situation finished.'
    )
  const last = turn.bodies.at(-1)
  const checks = grade(situation.expects, {
    message,
    outcome: turn.outcome,
    answer: turn.answer,
    toolCalls: turn.toolCalls,
    // What the turn's last request held: the message, its note and every tool result.
    given:
      last === undefined
        ? message
        : JSON.stringify((JSON.parse(last) as { messages: unknown }).messages),
  })
  return {
    key: situation.key,
    athlete: situation.athlete,
    message,
    answer: turn.answer,
    outcome: turn.outcome,
    tools: turn.toolCalls.map(({ name }) => name),
    checks,
    score: scoreOf(checks),
    faults: turn.failures.map(faultOf),
    rejected: turn.rejected,
    calls: turn.calls,
    costMicros: turn.calls.reduce((sum, call) => sum + costOf(call), 0),
    sentChars: turn.bodies.reduce((sum, body) => sum + body.length, 0),
  }
}
