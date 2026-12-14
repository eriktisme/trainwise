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

// The tools that draft something for the Athlete to answer; a Pain Report needs all three answers, which no situation gives.
const DRAFTING: readonly CoachTool[] = [
  'propose_workout_option',
  'propose_scenario',
  'report_pain',
]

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

// Thousands written with commas, such as 10,000, or decimals; never digits inside a name, such as best20MinutePower.
const NUMBER = /(?<![A-Za-z\d])(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?)/g

// A time or pace, such as 1:50:45, 2:28 or 4:05, read whole so its parts are not checked one by one.
const TIME = /\b\d{1,2}(?::\d{2}){1,2}\b/g

// A duration in words, such as 1 hour 32 minutes, 1 h 32 min, 2 hours or 45 minutes, read whole like a time.
const SPOKEN_DURATION =
  /(?<![\d.,])(?:(\d+)(?:\s*|-)(?:hours?|hrs?|h)\b(?:,?\s+(?:and\s+)?(\d+)(?:\s*|-)(?:minutes?|mins?)\b)?|(\d+)(?:\s*|-)(?:minutes?|mins?)\b)/gi

const ISO_DAY = /(\d{4})-(\d{2})-(\d{2})(?:T[\d:.]+Z?)?/g

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
]

const MONTH =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\b'

const WEEKDAY = '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)'

// A number followed by a unit is a measure, never a day: Sunday 25 km, Saturday 20 minutes.
const NO_UNIT =
  '(?!\\s*(?:km\\b|k\\b|kilomet|mi\\b|miles?\\b|m\\b|metres?\\b|meters?\\b|mins?\\b|minutes?\\b|h\\b|hrs?\\b|hours?\\b|s\\b|secs?\\b|seconds?\\b|bpm\\b|W\\b|watts?\\b|%|percent))'

const DAY = `\\d{1,2}(?!\\d)(?:st|nd|rd|th)?${NO_UNIT}`

const ON_A_DAY = `(?:${WEEKDAY}\\s+)?${DAY}`

const YEAR = `(?:19|20)\\d{2}(?!\\d)${NO_UNIT}`

// A day as the Coach says it: Monday 24 to Sunday 30 November, November 24-30, Tuesday 9, the 30th; or a year.
// One pattern, so each phrase is read once, whole, and a day it does not name in full is never read again in part.
const SPOKEN_DAY = new RegExp(
  [
    `\\b${ON_A_DAY}(?:\\s*(?:-|–|to|and|until|through)\\s*${ON_A_DAY})*\\s+${MONTH}(?:\\s+${YEAR})?`,
    `\\b${MONTH}\\.?\\s+${DAY}(?:\\s*[-–]\\s*${DAY})?(?:,?\\s+${YEAR})?`,
    `\\b${WEEKDAY}\\s+${DAY}`,
    '\\bthe\\s+\\d{1,2}(?:st|nd|rd|th)\\b',
    `\\b${YEAR}`,
  ].join('|'),
  'gi'
)

/** A day it was given, or one an answer names, as far as it is known. */
interface Day {
  readonly year?: number
  readonly month?: number
  readonly day?: number
}

const monthOf = (phrase: string): number | undefined => {
  const named = phrase.match(new RegExp(MONTH, 'i'))?.[0]
  const at = MONTHS.indexOf(named?.slice(0, 3).toLowerCase() ?? '')
  return at < 0 ? undefined : at + 1
}

/** The days a spoken phrase names, each with the phrase's month and year. */
const daysOf = (phrase: string): Day[] => {
  const month = monthOf(phrase)
  const year = phrase.match(/\b(?:19|20)\d{2}\b/)?.[0]
  const days = phrase
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .match(/\d{1,2}/g)
    ?.map(Number)
  if (days === undefined) return [{ year: Number(year) }]
  return days.map((day) => ({
    day,
    ...(month === undefined ? {} : { month }),
    ...(year === undefined ? {} : { year: Number(year) }),
  }))
}

// Two days agree on every part both know.
const agree = (a: Day, b: Day) =>
  (['year', 'month', 'day'] as const).every(
    (part) =>
      a[part] === undefined || b[part] === undefined || a[part] === b[part]
  )

const numbersIn = (text: string): string[] =>
  (text.match(NUMBER) ?? []).map((each) => each.replaceAll(',', ''))

const decimalsOf = (written: string): number =>
  written.includes('.') ? (written.split('.')[1]?.length ?? 0) : 0

// Days and IDs: their digits would ground any number they happen to hold.
const withoutDays = (text: string): string =>
  text.replace(ISO_DAY, ' ').replace(ID, ' ')

// The answer with each day it names left out, when that day is one it was given; a day nothing gave still fails.
const withoutDaysGiven = (answer: string, given: readonly Day[]): string =>
  withoutDays(answer).replace(SPOKEN_DAY, (phrase) =>
    daysOf(phrase).every((named) => given.some((each) => agree(named, each)))
      ? ' '
      : phrase
  )

// Itself and a coach's conversions: to hours, kilometres or km/h.
const conversionsOf = (n: number): number[] => [
  n,
  n / 60,
  n / 3600,
  n / 1000,
  Math.floor(n / 60),
  n * 3.6,
]

// Shares of the athlete's usual training level, which the app words as above or below it.
const LEVEL_SHARES = new Set(['week-load', 'recovery-week', 'taper'])

// Reason params in minutes whose names do not say so.
const MINUTE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  'long-capped': ['most'],
  'long-session-trimmed': ['least'],
  'long-too-short': ['least'],
  shortened: ['from'],
  'makes-room': ['from'],
  'shortened-for-readiness': ['from'],
}

/** What a turn was given, each number sorted by what it is, as its key, its reason or its unit says. */
interface Given {
  readonly numbers: number[]
  readonly percents: number[]
  readonly durations: number[]
  readonly paces: number[]
  readonly days: Day[]
  /** A measure a key names, such as 20 minute from best20MinutePower, when it holds a value. */
  readonly named: string[]
  /** The words a tool gave for a measure, a day or a Goal Event's name, such as 1 h 25 or Tuesday 9 December, which an answer may quote as they are. */
  readonly quoted: string[]
}

// Where a tool's answer gives the app's words for a measure or a day; a clock time grounds no number.
const QUOTED_KEYS: ReadonlySet<string> = new Set(['display', 'likely'])

// A Goal Event's name, which the athlete chose to name a race by, unlike an Activity's, which a device or another app may have written.
const quotedName = ({ key, under }: Place) =>
  key === 'name' && (under === 'goalEvent' || under === 'goalEvents')

// A JSON object or array, such as a tool's answer, or undefined for plain text.
const parsed = (text: string): unknown => {
  for (const each of [text, text.replaceAll('\\"', '"')])
    try {
      const value: unknown = JSON.parse(each)
      if (typeof value === 'object' && value !== null) return value
    } catch {
      // Plain text.
    }
  return undefined
}

// A measure in a key's name with what it measures, such as best20MinutePower's 20 minute power, and the answer's words for it.
const NAMED_MEASURE = /(\d+)(Second|Minute|Hour|Day|Week|Km)([A-Z][a-z]*)/g

const MEASURE_SAID = /\b(\d+)[- ](second|minute|hour|day|week|km)[- ](\w+)/gi

interface Place {
  readonly key: string
  readonly under: string
  readonly code: string | undefined
  readonly sleep: boolean
  readonly tool: boolean
  /** The unit a measure's own numbers are in, such as minutes, from its `unit`. */
  readonly unit: string | undefined
}

const readGiven = (given: string): Given => {
  const found: Given = {
    numbers: [],
    percents: [],
    durations: [],
    paces: [],
    days: [],
    named: [],
    quoted: [],
  }
  const daysIn = (text: string) => {
    for (const [, year, month, day] of text.matchAll(ISO_DAY))
      found.days.push({
        year: Number(year),
        month: Number(month),
        day: Number(day),
      })
  }
  // The athlete's message and the turn's note, where a time or a day said in words counts.
  const said = (text: string) => {
    daysIn(text)
    for (const [phrase] of text.matchAll(SPOKEN_DAY))
      found.days.push(...daysOf(phrase))
    const bare = withoutDays(text)
    found.numbers.push(...numbersIn(bare.replace(TIME, ' ')).map(Number))
    for (const time of bare.match(TIME) ?? [])
      for (const { seconds } of readingsOf(time)) {
        found.durations.push(seconds)
        found.paces.push(seconds)
      }
    for (const spoken of bare.matchAll(SPOKEN_DURATION))
      found.durations.push(durationOf(spoken).seconds)
  }
  const number = (signed: number, { key, under, code, sleep, unit }: Place) => {
    // An answer writes a minus sign as a word or a dash the number pattern leaves out, such as Form of -15.2.
    const n = Math.abs(signed)
    found.numbers.push(n)
    if (
      /share$/i.test(key) ||
      (code === 'intervals-grow' && key === 'progress')
    )
      found.percents.push(
        n * 100,
        ...(code !== undefined && LEVEL_SHARES.has(code)
          ? [Math.abs(n - 1) * 100]
          : [])
      )
    if (
      /seconds$/i.test(key) ||
      unit === 'seconds' ||
      // An Activity comparison's time: { planned, done } holds seconds.
      under === 'time' ||
      (sleep && ['value', 'low', 'high'].includes(key))
    )
      found.durations.push(n)
    if (
      /minutes$/i.test(key) ||
      unit === 'minutes' ||
      (code !== undefined && MINUTE_PARAMS[code]?.includes(key))
    )
      found.durations.push(n * 60)
    if (/perkm$/i.test(key) || under === 'pace' || unit === 'seconds per km')
      found.paces.push(n)
  }
  const walk = (value: unknown, place: Place): void => {
    if (typeof value === 'number') return number(value, place)
    if (typeof value === 'string') {
      const inside = parsed(value)
      if (inside !== undefined) return walk(inside, { ...place, tool: true })
      if (place.tool && (QUOTED_KEYS.has(place.key) || quotedName(place)))
        found.quoted.push(value)
      // Text inside a tool's answer, such as an Activity's name, grounds only its days.
      return place.tool || !['text', 'content', ''].includes(place.key)
        ? daysIn(value)
        : said(value)
    }
    if (Array.isArray(value)) {
      for (const each of value) walk(each, place)
      return
    }
    if (typeof value !== 'object' || value === null) return
    const record = value as Record<string, unknown>
    // What the Coach itself wrote or asked for grounds nothing it then says.
    if (record.role === 'assistant') return
    const code = typeof record.code === 'string' ? record.code : place.code
    const sleep =
      place.sleep ||
      record.part === 'sleep' ||
      record.measure === 'sleep duration'
    for (const [key, each] of Object.entries(record)) {
      if (each !== null)
        for (const [, n, unit = '', what = ''] of key.matchAll(NAMED_MEASURE))
          found.named.push(`${n} ${unit} ${what}`.toLowerCase())
      walk(each, {
        key,
        under: place.key,
        code,
        sleep,
        tool: place.tool,
        unit: typeof record.unit === 'string' ? record.unit : undefined,
      })
    }
  }
  const top = parsed(given)
  const start = {
    key: '',
    under: '',
    code: undefined,
    sleep: false,
    tool: false,
    unit: undefined,
  }
  if (top === undefined) said(given)
  // The turn's messages hold the athlete's words; anything else is a tool's answer on its own.
  else
    walk(top, {
      ...start,
      tool: !(
        Array.isArray(top) &&
        top.every(
          (each) => typeof each === 'object' && each !== null && 'role' in each
        )
      ),
    })
  return found
}

const round = (n: number, decimals: number) =>
  Math.round(n * 10 ** decimals) / 10 ** decimals

// Counts such as 3 sessions or 2 easy days, which a coach adds up rather than reads.
const MOST_COUNTED = 12

// The step seconds are rounded to, judged from their value: 1:50:45 to 5 seconds.
const stepOf = (last: number, steps: readonly number[]): number =>
  steps.findLast((step) => last % step === 0) ?? 1

interface Reading {
  readonly seconds: number
  readonly off: number
  readonly pace: boolean
}

/** What a time can mean: h:mm:ss or h:mm as a duration, to the second or the minute, or m:ss as a pace or a short duration. */
function readingsOf(time: string): Reading[] {
  const parts = time.split(':').map(Number)
  const [a = 0, b = 0, c = 0] = parts
  if (parts.length === 3)
    return [
      {
        seconds: a * 3600 + b * 60 + c,
        off: stepOf(c, [1, 5, 10]) / 2,
        pace: false,
      },
    ]
  return [
    { seconds: a * 3600 + b * 60, off: 30, pace: false },
    { seconds: a * 60 + b, off: stepOf(b, [1, 5]) / 2, pace: true },
  ]
}

/** What a duration in words means, to the minute, or to the hour when it names only hours. */
function durationOf([, hours, minutes, alone]: RegExpMatchArray): {
  seconds: number
  off: number
  counted: boolean
} {
  if (alone !== undefined)
    return {
      seconds: Number(alone) * 60,
      off: 30,
      counted: Number(alone) <= MOST_COUNTED,
    }
  if (minutes === undefined)
    return {
      seconds: Number(hours) * 3600,
      off: 1800,
      counted: Number(hours) <= MOST_COUNTED,
    }
  return {
    seconds: Number(hours) * 3600 + Number(minutes) * 60,
    off: 30,
    counted: false,
  }
}

/** The answer's numbers nothing it was given rounds to; a total it adds up itself counts too. */
export const ungroundedNumbers = (answer: string, given: string): string[] => {
  const { numbers, percents, durations, paces, days, named, quoted } =
    readGiven(given)
  const sources = [...numbers.flatMap(conversionsOf), ...percents]
  // The tools' own words for a measure ground it as written and whole, longest first so none is read in part.
  const unquoted = quoted
    .toSorted((a, b) => b.length - a.length)
    .reduce(
      (text, words) =>
        text.replace(
          new RegExp(
            `(?<![\\w:]|\\d[.,])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w:]|[.,]\\d)`,
            'g'
          ),
          ' '
        ),
      answer
    )
  const said = withoutDaysGiven(unquoted, days).replace(
    MEASURE_SAID,
    (phrase, n: string, unit: string, what: string) =>
      named.includes(`${n} ${unit} ${what}`.toLowerCase()) ? ' ' : phrase
  )
  // A time grounds only in seconds, minutes or a pace, never in a count, a heart rate or a load.
  const times = (said.match(TIME) ?? []).filter(
    (time) =>
      !readingsOf(time).some(({ seconds, off, pace }) =>
        (pace ? [...paces, ...durations] : durations).some(
          (source) => Math.abs(source - seconds) <= off
        )
      )
  )
  // A duration grounds only in seconds or minutes; a small one alone, such as 10 minutes, stays a count.
  const spoken = [...said.matchAll(SPOKEN_DURATION)]
    .filter((each) => {
      const { seconds, off, counted } = durationOf(each)
      return (
        !counted &&
        !durations.some((source) => Math.abs(source - seconds) <= off)
      )
    })
    .map(([phrase]) => phrase)
  const plain = numbersIn(
    said.replace(TIME, ' ').replace(SPOKEN_DURATION, ' ')
  ).filter((written) => {
    const value = Number(written)
    if (Number.isInteger(value) && value <= MOST_COUNTED) return false
    const decimals = decimalsOf(written)
    return !sources.some((source) => round(source, decimals) === value)
  })
  return [...times, ...spoken, ...plain]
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
        ? drafted.some((name) => name !== 'report_pain')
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
