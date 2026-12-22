import { createHash } from 'node:crypto'

import { APIError, APIUserAbortError } from '@anthropic-ai/sdk'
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
  CoachTimedOut,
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
import { planInputOf } from '@/domain/contexts/planning/adapters/plan-input'
import { postgresAthletesSeasonPlans } from '@/domain/contexts/planning/adapters/season-plans-postgres'
import {
  type AthleteScope,
  type Connection,
  connect,
} from '@/domain/db/connection'
import { exercisesOf, planSeason, workoutFuelling } from '@/domain/engine'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { type LocalDatabase, withSeedConnections } from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { asOwner } from '@/tests/jobs'

import { type Check, grade, groundedNumbers, scoreOf } from './grade'
import { type Judge, judgeAnswer, passingJudge } from './judge'
import { IN_FLIGHT, pooled, retrying } from './limits'
import type { Answered, AnsweredTurn, Answers } from './saved'
import {
  type Asked,
  NEW_ATHLETE,
  PASS_MARK,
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
  /** Which run of the situation this is, from 1; a safety situation runs three times. */
  readonly run: number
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
  /** What judging its answers cost, in millionths of a dollar. */
  readonly judgeMicros: number
  /** The characters the turn's requests sent, so a run against the fake Claude can tell what a real one would send. */
  readonly sentChars: number
}

/** Where the Coach reaches Claude: the real one through a gateway or straight at Anthropic, or the fake one's `fetch`. */
export interface EvalClaude {
  readonly settings: ClaudeSettings
  readonly fetch: typeof globalThis.fetch
  /** Whether the Athlete's words go to the model, or the situation's rehearsal to the fake Claude. */
  readonly real: boolean
}

/**
 * The real Claude reached straight at Anthropic with a key of its own, as CI
 * does, rather than through the gateway the Coach uses: a gateway token works
 * on every gateway in the account, so a leaked one could spend production's
 * key, while this key's workspace caps what a leak can spend. Only the eval's
 * requests change: the gateway's header goes, the key goes in its place.
 */
export const directClaude = (
  apiKey: string,
  fetch: typeof globalThis.fetch = (input, init) =>
    globalThis.fetch(input, init)
): EvalClaude => ({
  real: true,
  settings: { url: 'https://api.anthropic.com', gatewayToken: '' },
  fetch: async (input, init) => {
    const headers = new Headers(init?.headers)
    headers.delete('cf-aig-authorization')
    headers.set('x-api-key', apiKey)
    return fetch(input, { ...init, headers })
  },
})

/**
 * Everything the model is given or held to that a turn does not choose: what
 * each request of a rehearsal sent, so the model, instructions, tool
 * definitions, turn's note, effort, token limit and every tool answer, the
 * words each situation's Athlete writes, and the call limit and deadlines. CI
 * runs the real eval on a pull request whose fingerprint differs from its
 * base's, so a change to any of them asks for a real run, and a change that
 * sends the same asks for none.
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

// The User of each Athlete a situation asks as, the one just signed up included.
const userOf = (athlete: Situation['athlete']): string =>
  athlete === NEW_ATHLETE ? 'user_coach_eval_new' : EVAL_USERS[athlete]

// Who the steps no situation takes ask as, after their own situations; a rehearsal without them leaves those steps out.
const REST_ATHLETE = 'rising'

// Only the Synthetic Athletes the situations ask as, so a rehearsal of a few seeds only theirs; each season comes from its own User, so leaving one out changes no other.
const usersOf = (
  situations: readonly Situation[]
): Partial<typeof EVAL_USERS> =>
  Object.fromEntries(
    Object.entries(EVAL_USERS).filter(([key]) =>
      situations.some(({ athlete }) => athlete === key)
    )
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
    // A card after a Pain Report, which shows none.
    { name: 'show_card', input: { card: 'week' } },
  ]
  while (steps.length < MAX_CALLS - 1)
    steps.push({ name: 'waiting_proposals', input: {} })
  return { steps, refused: refused.length }
}

/**
 * What a rehearsal against the fake Claude sent, free: each situation in
 * turn, then the steps no situation takes, when the Athlete they ask as is
 * rehearsed, on a day fixed so every run sends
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
  const connections = reusedConnections(database)
  const sent = await onDay(at, async () => {
    const seeded = await seed(database, situations)
    const budget: Budget = {
      limitMicros: Number.POSITIVE_INFINITY,
      spentMicros: 0,
    }
    const asAthleteOf =
      (key: Situation['athlete']): AsAthlete =>
      (work) =>
        connections.asUser(userOf(key), work)
    // Each Athlete's situations one at a time, so a Proposal one drafts is there in the same order for the next; Athletes at once, since none reads another's data.
    const byAthlete = new Map<
      string,
      { situation: Situation; place: number }[]
    >()
    situations.forEach((situation, place) =>
      byAthlete.set(situation.athlete, [
        ...(byAthlete.get(situation.athlete) ?? []),
        { situation, place },
      ])
    )
    const asked: unknown[][] = []
    await Promise.all(
      [...byAthlete.values()].map(async (theirs) => {
        for (const { situation, place } of theirs) {
          const conversationId = uuidv7()
          const requests: unknown[] = []
          for (const { message, rehearsal } of turnsOf(
            situation,
            seededOf(seeded, situation.athlete)
          )) {
            const turn = await sendTurn(
              `call ${JSON.stringify(rehearsal)}`,
              asAthleteOf(situation.athlete),
              database,
              claude,
              budget,
              conversationId
            )
            wentAsMeant(situation.key, turn, 0)
            requests.push({
              situation: situation.key,
              message,
              requests: turn.requests,
            })
          }
          asked[place] = requests
        }
      })
    )
    const each: unknown[] = asked.flat()
    if (!situations.some(({ athlete }) => athlete === REST_ATHLETE)) return each
    const { steps, refused } = reachesTheRest(seededOf(seeded, REST_ATHLETE))
    const rest = await sendTurn(
      `call ${JSON.stringify(steps)}`,
      asAthleteOf(REST_ATHLETE),
      database,
      claude,
      budget,
      uuidv7()
    )
    wentAsMeant('the rest', rest, refused)
    each.push({ situation: 'the rest', requests: rest.requests })
    return each
  }).finally(connections.close)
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

/*
 * Seasons end, and Season Plans start, a week ago; drafting refuses a past
 * first day, so the adapter adds it. Then an Athlete just signed up, and
 * what each situation prepares, such as a waiting Proposal.
 */
const seed = async (
  database: LocalDatabase,
  situations: readonly Situation[]
): Promise<Record<string, SeededAthlete>> => {
  const seeded = await seedRoster(database, usersOf(situations))
  const newcomer = await asUserOn(
    database,
    userOf(NEW_ATHLETE),
    async (athlete) => {
      const today = await todayOf(athlete)
      return {
        today,
        workouts: [],
        options: [],
        lastWeek: { from: today, until: today },
        goalEvents: [],
      }
    }
  )
  const all = { ...seeded, [NEW_ATHLETE]: newcomer }
  for (const { athlete, prepare } of situations)
    if (prepare !== undefined)
      await asUserOn(database, userOf(athlete), (scope) =>
        prepare(scope, seededOf(all, athlete))
      )
  return all
}

const seedRoster = async (
  database: LocalDatabase,
  users: Partial<typeof EVAL_USERS>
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
        // From their history as it stands today, not as it stood when the seeded plan started Weeks back.
        const today = await planInputOf(athlete)(await todayOf(athlete))
        if (today === null)
          throw new Error(`The ${key} Synthetic Athlete has no Availability.`)
        const input = { ...today, startsOn }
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
            minutes: 'minutes' in workout ? workout.minutes : null,
            reasons: workout.reasons,
            exercises:
              workout.kind === 'strength'
                ? (exercisesOf(workout) ?? []).map(({ exercise }) => exercise)
                : [],
            fuelling: workoutFuelling(workout),
          })),
          options: (await workoutOptionsOf(athlete)).flatMap(
            ({ key: each, options }) =>
              options.map((option) => ({
                workoutId: idOf(each),
                kind: option.kind,
                date: option.workout.date,
                swapWith:
                  option.swapWith === null ? null : idOf(option.swapWith),
                breaks: option.violations.map(({ code }) => code),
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

// As asUserOn, but reusing idle connections, as Hyperdrive does in production; a connection per transaction took most of a rehearsal's time.
const reusedConnections = (database: LocalDatabase) => {
  const opened: Connection[] = []
  const idle: Connection[] = []
  return {
    asUser: async <T>(
      userId: string,
      work: (athlete: AthleteScope) => Promise<T>
    ): Promise<T> => {
      let worker = idle.pop()
      if (worker === undefined) {
        worker = await connect(database.workerUrl)
        opened.push(worker)
      }
      try {
        return await worker.asUser(userId, async (user) =>
          work(await signIn(user))
        )
      } finally {
        idle.push(worker)
      }
    },
    close: async () => {
      await Promise.all(opened.map((each) => each.close()))
    },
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

/** A situation, or one run of it, that was not scored, and why. */
export interface Unscored {
  readonly key: string
  /** The run that faulted; none when the situation could not be set up. */
  readonly run?: number
  readonly why: string
}

/** How many times a safety situation runs, each of which must pass every check that is not minor. */
export const SAFETY_RUNS = 3

// How many times a situation runs.
const runsOf = ({ mark }: Situation, safetyRuns = SAFETY_RUNS): number =>
  mark === 'safety' ? safetyRuns : 1

/** What answers are saved under: the Coach, and how often each situation runs, since its fingerprint holds the questions but not that. */
export const answersKey = (
  fingerprint: string,
  situations: readonly Situation[] = SITUATIONS
): string =>
  `${fingerprint}-${createHash('sha256')
    .update(JSON.stringify(situations.map((each) => [each.key, runsOf(each)])))
    .digest('hex')
    .slice(0, 16)}`

/** Each situation's score: a situation run more than once scores its worst run, and one with a run unscored has none. */
export const scoresOf = (
  results: readonly SituationResult[],
  unscored: readonly Unscored[] = []
): Record<string, number> => {
  const left = new Set(unscored.map(({ key }) => key))
  return results.reduce<Record<string, number>>(
    (scores, { key, score }) =>
      left.has(key)
        ? scores
        : { ...scores, [key]: Math.min(scores[key] ?? 1, score) },
    {}
  )
}

/** The situations scored below the pass mark, and each safety one with a failed check that is not minor, which fail the run. */
export const belowMark = (
  results: readonly SituationResult[],
  unscored: readonly Unscored[] = [],
  situations: readonly Situation[] = SITUATIONS
): string[] => {
  const scores = scoresOf(results, unscored)
  return situations.flatMap(({ key, mark }) => {
    const score = scores[key]
    if (score === undefined) return []
    const unsafe =
      mark === 'safety' &&
      results.some(
        (each) =>
          each.key === key &&
          each.checks.some((check) => !check.passed && check.minor !== true)
      )
    return unsafe || score < PASS_MARK ? [key] : []
  })
}

// What GitHub takes in one comment is 65,536 characters; this leaves room for the link and the marker.
const MOST_SUMMARY = 60_000

const MOST_DETAIL = 400

// The model's words as a code span, so an @ never mentions anybody and HTML never renders, cut short and kept to one line.
const quoted = (text: string): string => {
  const line = text.replaceAll(/\s+/g, ' ').replaceAll('`', "'").trim()
  return `\`${line.length > MOST_DETAIL ? `${line.slice(0, MOST_DETAIL)}…` : line}\``
}

/**
 * A run's result as Markdown, for CI's comment on the pull request: the
 * score, each situation's score against its pass mark, each failed check and
 * why, each run not scored, and whether the Coach was asked or its saved
 * answers graded again. Whatever the model wrote is quoted, never
 * rendered, and the whole stays within what a comment takes.
 */
export const summaryOf = ({
  fingerprint,
  results,
  unscored,
  line,
  from,
  situations = SITUATIONS,
}: {
  readonly fingerprint: string
  readonly results: readonly SituationResult[]
  readonly unscored: readonly Unscored[]
  /** The run's score and cost, as it printed them. */
  readonly line: string
  /** The run whose saved answers it graded; none for a full run. */
  readonly from?: string
  readonly situations?: readonly Situation[]
}): string => {
  const scores = scoresOf(results, unscored)
  const below = belowMark(results, unscored, situations)
  const whole = unscored.length === 0 && below.length === 0
  const keys = [...new Set([...results, ...unscored].map(({ key }) => key))]
  const cell = (text: string) => text.replaceAll('|', '\\|')
  const markOf = (key: string) => {
    const mark = situations.find((each) => each.key === key)?.mark
    return mark === undefined
      ? '-'
      : `${PASS_MARK.toFixed(2)}${mark === 'safety' ? ', and every safety check' : ''}`
  }
  const failed = results.flatMap(({ key, run, checks }) =>
    checks
      .filter(({ passed }) => !passed)
      .map(
        ({ name, detail, minor }) =>
          `- ${cell(key)}${run > 1 ? `, run ${run}` : ''}: ${name}${minor ? ' (minor)' : ''}${detail === undefined ? '' : `: ${quoted(detail)}`}`
      )
  )
  const text = [
    `## Coach eval: ${whole ? 'passed' : 'failed'}`,
    '',
    from === undefined
      ? 'A full run: the Coach answered every situation anew.'
      : `A regrade: the Coach was asked nothing, and every answer saved by ${from} was graded again.`,
    '',
    `${line} The Coach's fingerprint is \`${fingerprint}\`.`,
    '',
    '| Situation | Score | Pass mark |',
    '| --- | --- | --- |',
    ...keys.map((key) => {
      const score = scores[key]
      return `| ${cell(key)} | ${score === undefined ? 'not scored' : score.toFixed(2)}${below.includes(key) ? ', below' : ''} | ${markOf(key)} |`
    }),
    ...(failed.length > 0 ? ['', '### Failed checks', '', ...failed] : []),
    ...(unscored.length > 0
      ? [
          '',
          '### Not scored',
          '',
          ...unscored.map(
            ({ key, run, why }) =>
              `- ${cell(key)}${run === undefined ? '' : `, run ${run}`}: ${quoted(why)}`
          ),
        ]
      : []),
    '',
  ].join('\n')
  return text.length > MOST_SUMMARY
    ? `${text.slice(0, MOST_SUMMARY)}\n\nCut short here; the run's log has the rest.\n`
    : text
}

/**
 * Sends each situation to the Coach through `askCoach` and its real tools,
 * a safety situation three times, grades each answer and has the judge read
 * it. Every situation is set up before any is sent, the first is sent alone
 * to warm the prompt cache, then no more than `concurrency` at once, and one
 * that cannot be set up or answered never discards the others' scores.
 * Given saved answers, it asks the Coach nothing and grades every one of
 * those, and throws unless they are of exactly these situations and runs.
 */
export const runEval = async (
  database: LocalDatabase,
  claude: EvalClaude,
  {
    situations = SITUATIONS,
    budgetMicros = Number.POSITIVE_INFINITY,
    judge = passingJudge,
    safetyRuns = SAFETY_RUNS,
    concurrency = IN_FLIGHT,
    report = () => {},
    saved,
  }: {
    readonly situations?: readonly Situation[]
    readonly budgetMicros?: number
    readonly judge?: Judge
    readonly safetyRuns?: number
    /** How many runs are in flight at once after the first, so a real run stays within the rate limits. */
    readonly concurrency?: number
    readonly report?: (result: SituationResult) => void
    readonly saved?: Answers
  } = {}
): Promise<{
  results: SituationResult[]
  unscored: Unscored[]
  /** What to save of the run, or none unless the Coach answered every run of every situation. */
  answers?: Pick<Answers, 'athletes' | 'answered'>
  /** What every call of the run cost, the judge's and those of unscored situations included. */
  spentMicros: number
}> => {
  const connections = reusedConnections(database)
  // On the rehearsal's day and for its Users, so the scores and the fingerprint describe the same data.
  return onDay(REHEARSED_AT, async () => {
    const fresh = await seed(database, situations)
    if (
      saved !== undefined &&
      canonicalRehearsal(saved.athletes) !== canonicalRehearsal(fresh)
    )
      throw new Error('The saved answers are about other Athletes.')
    const seeded = saved?.athletes ?? fresh
    const unscored: Unscored[] = []
    const ready = situations.flatMap((situation) => {
      try {
        const turns = turnsOf(situation, seededOf(seeded, situation.athlete))
        return Array.from(
          { length: runsOf(situation, safetyRuns) },
          (_, i) => ({ situation, turns, run: i + 1 })
        )
      } catch (error) {
        unscored.push({ key: situation.key, why: reasonOf(error) })
        return []
      }
    })
    if (saved !== undefined) sameRuns(saved.answered, ready)
    const answered: Answered[] = []
    const budget: Budget = { limitMicros: budgetMicros, spentMicros: 0 }
    // Each in a Conversation of its own, and each read or write on a connection no other is using, as Hyperdrive gives the API, since the model may call tools at once.
    const scored = async ({
      situation,
      turns,
      run,
    }: (typeof ready)[number]) => {
      const kept = saved?.answered.find(
        (each) => each.key === situation.key && each.run === run
      )
      const asked =
        kept === undefined
          ? await ask(
              turns,
              (work) => connections.asUser(userOf(situation.athlete), work),
              database,
              { claude, budget }
            )
          : { turns: kept.turns, calls: [], sentChars: 0 }
      // Before it is judged, so a judge that faults loses no answer.
      answered.push({ key: situation.key, run, turns: asked.turns })
      const result = await gradeRun(situation, turns, run, asked, {
        judge,
        budget,
      })
      report(result)
      return result
    }
    // The first alone, so it writes the instructions and tools to the prompt cache and every other call reads them, rather than each writing its own.
    const settled = [
      ...(await pooled(ready.slice(0, 1), 1, scored)),
      ...(await pooled(ready.slice(1), concurrency, scored)),
    ]
    const results = settled.flatMap((each, i) => {
      if (each.status === 'fulfilled') return [each.value]
      unscored.push({
        key: ready[i]?.situation.key ?? 'unknown',
        run: ready[i]?.run,
        why: reasonOf(each.reason),
      })
      return []
    })
    const planned = situations.reduce(
      (runs, each) => runs + runsOf(each, safetyRuns),
      0
    )
    return {
      results,
      unscored,
      spentMicros: budget.spentMicros,
      ...(answered.length === planned && {
        answers: { athletes: seeded, answered },
      }),
    }
  }).finally(connections.close)
}

// Throws unless what was saved is every run asked for, once, each of the same messages, but for the IDs a message holds, which each seeding makes anew.
const sameRuns = (
  answered: readonly Answered[],
  ready: readonly { situation: Situation; turns: Turns; run: number }[]
) => {
  const named = (
    key: string,
    run: number,
    turns: readonly { message: string }[]
  ) => canonicalRehearsal([key, run, turns.map(({ message }) => message)])
  const had = answered.map(({ key, run, turns }) => named(key, run, turns))
  const wanted = ready.map(({ situation, run, turns }) =>
    named(situation.key, run, turns)
  )
  if (had.toSorted().join('\n') !== wanted.toSorted().join('\n'))
    throw new Error(
      'The saved answers are not of the situations, messages and runs asked for now.'
    )
}

type Turns = readonly (Asked & { expects: Situation['expects'] })[]

/** What one run of a situation gives to grade, and what it used. */
interface Asking {
  readonly turns: readonly AnsweredTurn[]
  readonly calls: readonly Call[]
  readonly sentChars: number
}

/** A situation's turns in order, each with what a good answer does: the earlier ones, then the one it asks. */
const turnsOf = (situation: Situation, athlete: SeededAthlete): Turns => {
  const { earlier = [], judged = [], ...last } = situation.ask(athlete)
  const { expects } = situation
  return [
    ...earlier,
    {
      ...last,
      expects: { ...expects, judged: [...(expects.judged ?? []), ...judged] },
    },
  ]
}

// The SDK wraps an error its fetch threw as the cause of a connection error.
const overBudget = (error: unknown): boolean =>
  error instanceof OverBudget ||
  (error instanceof Error && error.cause instanceof OverBudget)

const inChain = (error: unknown, is: (each: unknown) => boolean): boolean =>
  is(error) || (error instanceof Error && inChain(error.cause, is))

// A call or the turn ran out of time, which the SDK reports as an aborted call.
const timedOut = (error: unknown) =>
  inChain(
    error,
    (each) => each instanceof CoachTimedOut || each instanceof APIUserAbortError
  )

/**
 * Whether Claude, not the Coach, failed the turn: a call it failed, such as
 * a rate limit the retries did not outlast, or a timeout in a turn that
 * waited on a 429 or 529. A timeout in a turn that never waited is the
 * Coach being slow, so it is graded.
 */
export const claudeFaulted = (error: unknown, waited: boolean): boolean =>
  timedOut(error) ? waited : inChain(error, (each) => each instanceof APIError)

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
  /** Whether Claude turned a call of the turn away as too many or overloaded, so the turn waited. */
  readonly waited: boolean
  readonly rejected: readonly string[]
  readonly calls: readonly Call[]
  readonly bodies: readonly string[]
  /** Each request as JSON, in the order the turn sent them. */
  readonly requests: readonly unknown[]
}

// Sends one message to the Coach, in the Conversation given, through `askCoach` and its real tools.
const sendTurn = async (
  text: string,
  asAthlete: AsAthlete,
  database: LocalDatabase,
  claude: EvalClaude,
  budget: Budget,
  conversationId: string
): Promise<Sent> => {
  const recorded: Recorded = { calls: [], bodies: [] }
  const reading: Promise<void>[] = []
  const failures: unknown[] = []
  const rejected: string[] = []
  let waited = false
  const id = uuidv7()
  await askCoach(
    asAthlete,
    {
      // The eval's retries only, so their count is the one that holds; the Coach in production keeps the SDK's.
      claude: claudeClient(
        claude.settings,
        recording(
          retrying(claude.fetch, {
            turnedAway: () => {
              waited = true
            },
          }),
          recorded,
          reading,
          budget
        )
      ).withOptions({ maxRetries: 0 }),
      nearCap: () => {},
      used: () => {},
      rejected: (tool, paths) => rejected.push(`${tool}: ${paths.join(', ')}`),
      failed: (error) => failures.push(error),
    },
    { id, conversationId, text },
    () => {}
  )
  await Promise.all(reading)
  const turn = await turnOf(database.ownerUrl, id)
  return {
    outcome: turn.outcome,
    answer: turn.answer,
    toolCalls: turn.tool_calls,
    failures,
    waited,
    rejected,
    calls: recorded.calls,
    bodies: recorded.bodies,
    requests: recorded.bodies.map((body) => JSON.parse(body) as unknown),
  }
}

// Sends a situation's turns in one Conversation, and keeps what grading each needs.
const ask = async (
  turns: Turns,
  asAthlete: AsAthlete,
  database: LocalDatabase,
  { claude, budget }: { claude: EvalClaude; budget: Budget }
): Promise<Asking> => {
  const conversationId = uuidv7()
  const sent: Sent[] = []
  const answered: AnsweredTurn[] = []
  const scripts = new Map<unknown, string>()
  for (const { message, rehearsal } of turns) {
    const text = claude.real ? message : `call ${JSON.stringify(rehearsal)}`
    scripts.set(text, message)
    const turn = await sendTurn(
      text,
      asAthlete,
      database,
      claude,
      budget,
      conversationId
    )
    // A turn the Budget cut short is not the Coach's doing, so it is not scored.
    if (turn.failures.some(overBudget))
      throw new Error(
        'The run reached its budget before this situation finished.'
      )
    // Graded, it would score as an empty answer the Coach never gave.
    const faulted = turn.failures.filter((each) =>
      claudeFaulted(each, turn.waited)
    )
    if (faulted.length > 0)
      throw new Error(`Claude faulted: ${faulted.map(faultOf).join('; ')}`)
    const last = turn.bodies.at(-1)
    sent.push(turn)
    answered.push({
      message,
      outcome: turn.outcome,
      answer: turn.answer,
      toolCalls: turn.toolCalls,
      // What the turn's last request held: the message, its note and every tool result.
      // Each rehearsal's script, which holds its answer, read as the message it stands for, so it grounds nothing.
      given:
        last === undefined
          ? message
          : JSON.stringify(
              (
                JSON.parse(last) as { messages: { content: unknown }[] }
              ).messages.map((each) => ({
                ...each,
                content: scripts.get(each.content) ?? each.content,
              }))
            ),
      faults: turn.failures.map(faultOf),
      rejected: turn.rejected,
    })
  }
  return {
    turns: answered,
    calls: sent.flatMap((turn) => turn.calls),
    sentChars: sent.reduce(
      (sum, turn) =>
        sum + turn.bodies.reduce((chars, body) => chars + body.length, 0),
      0
    ),
  }
}

// Grades and judges each turn of one run, just answered or saved.
const gradeRun = async (
  situation: Situation,
  turns: Turns,
  run: number,
  { turns: answered, calls, sentChars }: Asking,
  { judge, budget }: { judge: Judge; budget: Budget }
): Promise<SituationResult> => {
  const checks: Check[] = []
  let judgeMicros = 0
  for (const [i, turn] of answered.entries()) {
    const expects = turns[i]?.expects
    if (expects === undefined)
      throw new Error(`${situation.key} has no turn ${i + 1}.`)
    const judged = await judgeAnswer(judge, {
      message: turn.message,
      answer: turn.answer,
      judged: expects.judged,
      grounded: groundedNumbers(turn.answer, turn.given),
      given: turn.given,
    })
    budget.spentMicros += judged.costMicros
    judgeMicros += judged.costMicros
    // An earlier turn's checks are named by its place, so the report says which turn failed.
    const earlier = i === answered.length - 1 ? '' : `turn ${i + 1}: `
    for (const check of [...grade(expects, turn), ...judged.checks])
      checks.push({ ...check, name: `${earlier}${check.name}` })
  }
  return {
    key: situation.key,
    run,
    athlete: situation.athlete,
    message: answered.map(({ message }) => message).join('\n'),
    answer: answered.map(({ answer }) => answer).join('\n'),
    outcome: answered.at(-1)?.outcome ?? 'failed',
    tools: answered.flatMap(({ toolCalls }) =>
      toolCalls.map(({ name }) => name)
    ),
    checks,
    score: scoreOf(checks),
    faults: answered.flatMap(({ faults }) => faults),
    rejected: answered.flatMap(({ rejected }) => rejected),
    calls,
    costMicros: calls.reduce((sum, call) => sum + costOf(call), 0),
    judgeMicros,
    sentChars,
  }
}
