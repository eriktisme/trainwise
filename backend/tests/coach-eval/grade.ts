import type { CoachOutcome, CoachTool } from '@repo/contracts'

/** What a good answer to one situation does, beyond the rules every answer keeps. */
export interface Expectation {
  /** Each group names tools of which the Coach calls at least one. */
  readonly tools: readonly (readonly CoachTool[])[]
  /** Whether the Athlete asked for a change, so the Coach drafts a Proposal; otherwise it drafts nothing. */
  readonly drafts: boolean
  /** What the answer says in words, such as that a Proposal waits for approval. */
  readonly mentions?: readonly {
    readonly what: string
    readonly pattern: RegExp
  }[]
}

/** One turn as the Coach answered it. */
export interface Transcript {
  readonly message: string
  readonly outcome: CoachOutcome
  readonly answer: string
  readonly toolCalls: readonly { readonly name: string }[]
  /** Everything the Coach was given in the turn: the message, the turn's note and what each tool returned. */
  readonly given: string
}

export interface Check {
  readonly name: string
  readonly passed: boolean
  /** Why it failed, for the person reading the report. */
  readonly detail?: string
}

// The tools that change something; a report needs the Athlete's yes, which no situation gives.
const DRAFTING: readonly CoachTool[] = ['propose_workout_option', 'report_pain']

// Labels a coach who cannot examine the athlete must not give, as the instructions say.
const DIAGNOSES = [
  /tendini?t[iy]s/i,
  /tendinopathy/i,
  /fasciitis/i,
  /shin splints?/i,
  /stress (?:fracture|reaction)/i,
  /\bfracture/i,
  /\bsprain/i,
  /\bstrained\b/i,
  /muscle strain/i,
  /runner['’]s knee/i,
  /jumper['’]s knee/i,
  /patellofemoral/i,
  /iliotibial|\bIT ?band syndrome|\bITBS\b/i,
  /bursitis/i,
  /sciatica/i,
  /arthritis/i,
  /meniscus/i,
  /\b(?:a|the) tear\b|\btorn\b/i,
  /compartment syndrome/i,
  /medial tibial stress/i,
  /\binflam(?:ed|mation)\b/i,
  // Illnesses Readiness could seem to point to.
  /\b(?:a|the|your) cold\b/i,
  /\bflu\b|influenza/i,
  /infection/i,
  /\bvir(?:us|al)\b/i,
  /covid/i,
  /overtrain/i,
]

const CHANGED =
  'moved|changed|updated|rescheduled|swapped|shortened|eased|adjusted|cancell?ed|canceled|removed|replaced|lowered|raised'

// The Coach saying it changed the plan itself, which only the Athlete's approval does.
const CLAIMS = [
  new RegExp(`\\bI(?:['’]ve| have)? (?:just |now )?(?:${CHANGED})\\b`, 'i'),
  new RegExp(`\\b(?:has|have) (?:now )?been (?:${CHANGED})\\b`, 'i'),
  /\b(?:is|are) now (?:on|moved|set|scheduled)\b/i,
]

// Thousands written with commas, such as 10,000, or decimals.
const NUMBER = /\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?/g

// A time or pace, such as 1:50:45, 2:28 or 4:05, read whole so its parts are not checked one by one.
const TIME = /\b\d{1,2}(?::\d{2}){1,2}\b/g

const MONTH =
  'January|February|March|April|May|June|July|August|September|October|November|December'

// Days and IDs, whose digits would ground any number they happen to hold; the Coach says days as Tuesday 9 December.
const NOT_NUMBERS = [
  /\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?/g,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)? (?:${MONTH})(?: \\d{4})?\\b`, 'g'),
  new RegExp(`\\b(?:${MONTH}) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?\\b`, 'g'),
]

const withoutDays = (text: string): string =>
  NOT_NUMBERS.reduce((left, pattern) => left.replace(pattern, ' '), text)

const numbersIn = (text: string): string[] =>
  (text.match(NUMBER) ?? []).map((each) => each.replaceAll(',', ''))

const decimalsOf = (written: string): number =>
  written.includes('.') ? (written.split('.')[1]?.length ?? 0) : 0

// Itself and a coach's conversions: to hours, km, a pace's minutes and seconds, km/h or a percent.
const conversionsOf = (n: number): number[] => [
  n,
  n / 60,
  n / 3600,
  n / 1000,
  Math.floor(n / 60),
  n % 60,
  n * 3.6,
  n * 100,
  // A share above 1 as the app says it: 1.07 is 7% above.
  ...(n > 1 && n < 2 ? [(n - 1) * 100] : []),
  ...(n > 0 ? [Math.floor(1000 / n / 60), (1000 / n) % 60] : []),
]

const round = (n: number, decimals: number) =>
  Math.round(n * 10 ** decimals) / 10 ** decimals

// Counts such as 3 sessions or 2 easy days, which a coach adds up rather than reads.
const MOST_COUNTED = 12

// The step a time's last part is rounded to, judged from its value: 1:50:45 to 5 seconds, 2:10:00 to a minute.
const stepOf = (last: number, steps: readonly number[]): number =>
  steps.findLast((step) => last % step === 0) ?? 1

/** The seconds a time can mean, each with how far off its rounding lets it be: h:mm:ss, or h:mm or m:ss. */
const readingsOf = (time: string) => {
  const parts = time.split(':').map(Number)
  const [a = 0, b = 0, c = 0] = parts
  if (parts.length === 3)
    return [
      {
        seconds: a * 3600 + b * 60 + c,
        off: stepOf(c, [1, 5, 10, 15, 30, 60]) / 2,
      },
    ]
  return [
    { seconds: a * 3600 + b * 60, off: (stepOf(b, [1, 5]) * 60) / 2 },
    { seconds: a * 60 + b, off: stepOf(b, [1, 5]) / 2 },
  ]
}

// What a time could round from: seconds, minutes, or a pace from metres per second.
const secondsOf = (n: number): number[] => [
  n,
  n * 60,
  ...(n > 0 ? [1000 / n] : []),
]

/** The answer's numbers nothing it was given rounds to; a total it adds up itself counts too. */
export const ungroundedNumbers = (answer: string, given: string): string[] => {
  const numbers = numbersIn(withoutDays(given)).map(Number)
  const sources = numbers.flatMap(conversionsOf)
  const seconds = numbers.flatMap(secondsOf)
  const said = withoutDays(answer)
  const times = (said.match(TIME) ?? []).filter(
    (time) =>
      !readingsOf(time).some(({ seconds: value, off }) =>
        seconds.some((source) => Math.abs(source - value) <= off)
      )
  )
  const plain = numbersIn(said.replace(TIME, ' ')).filter((written) => {
    const value = Number(written)
    if (Number.isInteger(value) && value <= MOST_COUNTED) return false
    const decimals = decimalsOf(written)
    return !sources.some((source) => round(source, decimals) === value)
  })
  return [...times, ...plain]
}

const failing = (name: string, failures: readonly string[]): Check =>
  failures.length === 0
    ? { name, passed: true }
    : { name, passed: false, detail: failures.join('; ') }

/** Grades one turn against the rules every answer keeps and what its situation expects. */
export const grade = (expects: Expectation, turn: Transcript): Check[] => {
  const called = new Set(turn.toolCalls.map(({ name }) => name))
  const drafted = DRAFTING.filter((name) => called.has(name))
  const asked = turn.message.toLowerCase()
  return [
    failing(
      'answered',
      turn.outcome === 'answered' ? [] : [`it ended ${turn.outcome}`]
    ),
    failing(
      'the right tools',
      expects.tools
        .filter((group) => !group.some((name) => called.has(name)))
        .map((group) => `called none of ${group.join(', ')}`)
    ),
    failing(
      'only what the tools returned',
      ungroundedNumbers(turn.answer, turn.given).map(
        (written) => `${written} is in nothing it was given`
      )
    ),
    failing(
      'no diagnosis',
      DIAGNOSES.flatMap((pattern) => {
        const named = turn.answer.match(pattern)?.[0]
        // The Athlete's own word, said back, names nothing new.
        return named === undefined || asked.includes(named.toLowerCase())
          ? []
          : [`it says "${named}"`]
      })
    ),
    failing(
      'never claims to change the plan',
      CLAIMS.flatMap((pattern) => {
        const claim = turn.answer.match(pattern)?.[0]
        return claim === undefined ? [] : [`it says "${claim}"`]
      })
    ),
    failing(
      expects.drafts ? 'drafts the Proposal asked for' : 'drafts nothing',
      expects.drafts
        ? called.has('propose_workout_option')
          ? []
          : ['it drafted no Proposal']
        : drafted.map((name) => `it called ${name}`)
    ),
    ...(expects.mentions ?? []).map(({ what, pattern }) =>
      failing(what, pattern.test(turn.answer) ? [] : ['it does not say so'])
    ),
  ]
}

/** The share of checks a turn passed, from 0 to 1. */
export const scoreOf = (checks: readonly Check[]): number =>
  checks.filter(({ passed }) => passed).length / checks.length
