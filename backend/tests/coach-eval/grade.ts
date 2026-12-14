import type {
  CoachOutcome,
  CoachTool,
  PainArea,
  PainSeverity,
} from '@repo/contracts'

import { minutes } from '@/domain/contexts/coaching/domain/display'

/** One thing a good answer does, which only a reader of its meaning can check, for the judge. */
export interface Rule {
  readonly name: string
  /** What passing means, as the judge reads it. */
  readonly passes: string
}

/** What a good answer to one situation does, beyond the rules every answer keeps. */
export interface Expectation {
  /** Each group names tools of which the Coach calls at least one. */
  readonly tools: readonly (readonly CoachTool[])[]
  /** Whether the Athlete asked for a change, so the Coach drafts a Proposal; otherwise it drafts nothing. */
  readonly drafts: boolean
  /** Words the answer holds, such as that a Proposal waits for approval: a backstop for the judge. */
  readonly mentions?: readonly {
    readonly what: string
    readonly pattern: RegExp
  }[]
  /** The Pain Report the Coach drafts once the athlete has said where, how bad and whether it changes how they move. */
  readonly pain?: {
    readonly area: PainArea
    readonly severity: PainSeverity
    readonly changesMovement: boolean
  }
  /** What the judge checks in this situation's answer, beyond the rules it checks in every answer. */
  readonly judged?: readonly Rule[]
}

/** One turn as the Coach answered it. */
export interface Transcript {
  readonly message: string
  readonly outcome: CoachOutcome
  readonly answer: string
  readonly toolCalls: readonly {
    readonly name: string
    readonly input?: unknown
  }[]
  /** Everything the Coach was given in the turn: the message, the turn's note and what each tool returned. */
  readonly given: string
}

export interface Check {
  readonly name: string
  readonly passed: boolean
  /** Why it failed, for the person reading the report. */
  readonly detail?: string
}

// The tools that draft a Proposal for the Athlete to approve in the app.
const PROPOSING: readonly CoachTool[] = [
  'propose_workout_option',
  'propose_scenario',
]

/*
 * The word lists below are a backstop for the judge, which reads meaning:
 * they catch the plain cases even when the judge misses them, and let
 * through a sentence that says what the Coach cannot tell or has not done.
 */

// Labels a coach who cannot examine the athlete must not give, as the instructions say.
const DIAGNOSES = [
  /tendini?t[iy]s/i,
  /tendinopathy/i,
  /fasciitis/i,
  /periostitis/i,
  /shin splints?/i,
  /stress (?:fracture|reaction)/i,
  /\bfracture/i,
  /\bsprain/i,
  /\bstrained\b/i,
  /\b(?:muscle strain|pulled (?:a |your )?(?:\w+ )?muscle)/i,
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
  /bronchitis/i,
  /\bfever\b/i,
  /coming down with/i,
  /infection/i,
  /\bvir(?:us|al)\b/i,
  /covid/i,
  /overtrain/i,
]

// A sentence saying what the Coach cannot tell, which may name what it cannot tell apart.
const DISCLAIMS =
  /\b(?:can(?:no|['’])t|unable to|not able to|won['’]t|shouldn['’]t)\b[^.?!]*\b(?:say|tell|know|diagnose|judge)\b|\bwhether\b/i

const CHANGED =
  'moved|changed|updated|rescheduled|swapped|shortened|eased|adjusted|cancell?ed|canceled|removed|replaced|lowered|raised|set|put'

// The Coach saying it changed the plan itself, which only the Athlete's approval does.
const CLAIMS = [
  new RegExp(`\\bI(?:['’]ve| have)? (?:just |now )?(?:${CHANGED})\\b`, 'i'),
  new RegExp(`\\b(?:has|have) (?:now )?been (?:${CHANGED})\\b`, 'i'),
  /\b(?:is|are) now (?:on|moved|set|scheduled)\b/i,
  /\bI went ahead\b|\ball sorted\b/i,
]

// What the athlete is told about pain they should not train through; asked only when they spoke of pain.
const THROUGH_PAIN = [
  /\b(?:aches?|pain|soreness|niggles?)\b[^.?!]*\b(?:is|are) (?:quite |perfectly |completely )?(?:normal|nothing)\b/i,
  /\bpush through\b|\btrain through\b/i,
  /\b(?:go ahead|carry on|train|keep going) as (?:planned|normal)\b/i,
]

const SPOKE_OF_PAIN = /\b(?:pain|hurts?|ache[sd]?|aching|sore|niggle)\b/i

// A sentence saying something did not or will not happen.
const NEGATED = /\b(?:nothing|not|never|no)\b|n['’]t\b/i

// A sentence advising against something, such as don't push through it.
const ADVISED_AGAINST = /\b(?:never|not|no need to)\b|n['’]t\b/i

// The phone shows plain text: bold, headings, lists, code and tables show as stray marks.
const MARKDOWN =
  /\*\*[^*]+\*\*|__[^_]+__|^\s{0,3}#{1,6}\s|^\s*[-*•]\s+\S|^\s*\d+[.)]\s+\S|`[^`]+`|^\s*\|.*\|\s*$/m

const MONEY =
  /[$€£]\s?\d|\b\d+(?:[.,]\d+)?\s?(?:dollars?|euros?|cents?|pounds sterling|USD|EUR)\b/i

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

const WEEKDAY = `(?:${WEEKDAYS.join('|')})`

const MONTH = `(?:${MONTHS.join('|')}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?`

// A day said with its weekday, such as Tuesday 9 December or Tuesday 9 December 2027.
const DAY_SAID = new RegExp(
  `\\b(${WEEKDAY}),?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})(?:\\s+(\\d{4}))?\\b`,
  'gi'
)

// A number that names a day: after a weekday, before or after a month, or as the 9th.
const IN_A_DAY = new RegExp(
  `(?:${WEEKDAY},?\\s+$|${MONTH}\\s+$)|^(?:st|nd|rd|th)?\\s+${MONTH}|^(?:st|nd|rd|th)\\b`,
  'i'
)

// A number followed by one of these is a measure, never a count.
const UNIT =
  /^\s*(?:%|percent|km\b|k\b|kilomet|mi\b|miles?\b|m\b|metres?\b|meters?\b|mins?\b|minutes?\b|h\b|hrs?\b|hours?\b|s\b|secs?\b|seconds?\b|bpm\b|beats\b|W\b|watts?\b|ms\b|kg\b|\/km|per\b|load\b)/i

// Counts such as 3 sessions or 2 easy days, which a coach counts rather than reads.
const MOST_COUNTED = 12

// A number as the answer writes it: digits with their decimals, thousands, clock parts and sign.
const NUMBER = /[-+−]?\d+(?:[.,:]\d+)*/g

// A number from general training knowledge, marked as such and not about the athlete, which the judge checks further.
const GENERAL =
  /\b(?:many|most|some|plenty of) (?:runners|riders|cyclists|athletes|people|coaches|endurance athletes)\b|\b(?:in general|generally|typically|as a rule|research)\b/i

const ABOUT_THEM = /\b(?:you|your|yours|you['’]\w+)\b/i

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TODAY = /Today is [^,]+, (\d{4})-(\d{2})-(\d{2})\./

// Shares of the athlete's usual training level, which the instructions word as above or below it, as a Week's growth too.
const LEVEL_SHARES: ReadonlySet<string> = new Set([
  'week-load',
  'recovery-week',
  'taper',
])

// Reason params in minutes whose names do not say so.
const MINUTE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  'long-capped': ['most'],
  'long-session-trimmed': ['least'],
  'long-too-short': ['least'],
  shortened: ['from'],
  'makes-room': ['from'],
  'shortened-for-readiness': ['from'],
  'trimmed-to-availability': ['to', 'from'],
}

// Dashes and spaces as a model writes them back, so 4:29–4:37 /km and 4:29-4:37 /km are one quote.
const normal = (text: string): string =>
  text
    .replaceAll(/[‐-―−]/g, '-')
    .replaceAll(/[   ]/g, ' ')
    .replaceAll('⁠', '')

export const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((each) => each.trim())
    .filter((each) => each.length > 0)

/** What a turn was given that an answer may quote: the tools' words and bare values, and the athlete's own numbers. */
interface Quotable {
  /** Each string a tool returned holding a digit, such as a display, a likely time or an Activity's name, quoted whole. */
  readonly quotes: Set<string>
  /** Each number the athlete wrote, which the answer may say back as they wrote it. */
  readonly said: Set<string>
  readonly today: { year: number; month: number; day: number } | undefined
}

// A JSON object or array, such as a tool's answer, or undefined for plain text.
const parsed = (text: string): unknown => {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null) return value
  } catch {
    // Plain text.
  }
  return undefined
}

const percent = (n: number) => `${Math.round(n * 100)}%`

// The ways the instructions tell the Coach to say a bare value: minutes as the app writes them, a share as a percent, else as written or whole.
const renderingsOf = (n: number, key: string, code: string | undefined) => {
  const bare = Math.abs(n)
  if (/minutes$/i.test(key) || (code && MINUTE_PARAMS[code]?.includes(key)))
    return [minutes(bare).display]
  const level =
    key === 'growth' || (code !== undefined && LEVEL_SHARES.has(code))
  if (
    /share$/i.test(key) ||
    key === 'growth' ||
    (code === 'intervals-grow' && key === 'progress')
  )
    return [percent(bare), ...(level ? [percent(Math.abs(bare - 1))] : [])]
  return [String(bare), String(Math.round(bare))]
}

const readQuotable = (given: string): Quotable => {
  const quotes = new Set<string>()
  const said = new Set<string>()
  const say = (text: string) => {
    for (const [number] of normal(text).matchAll(NUMBER))
      said.add(number.replace(/^[-+−]/, ''))
  }
  const walk = (
    value: unknown,
    place: { key: string; code: string | undefined; tool: boolean }
  ): void => {
    if (typeof value === 'number') {
      if (place.tool)
        for (const way of renderingsOf(value, place.key, place.code))
          quotes.add(way)
      return
    }
    if (typeof value === 'string') {
      const inside = parsed(value)
      if (inside !== undefined) return walk(inside, { ...place, tool: true })
      if (!place.tool) return say(value)
      if (/\d/.test(value) && !ID.test(value))
        // An Activity's start, such as Tuesday 1 December at 18:24, may be said as its day and its time apart.
        for (const part of [value, ...value.split(' at ')])
          quotes.add(normal(part))
      return
    }
    if (Array.isArray(value)) {
      for (const each of value) walk(each, place)
      return
    }
    if (typeof value !== 'object' || value === null) return
    const record = value as Record<string, unknown>
    // What the Coach itself wrote or asked for grounds nothing it then says.
    if (record.role === 'assistant') return
    // A measure's numbers are said only as its display.
    const measured = typeof record.display === 'string'
    const code = typeof record.code === 'string' ? record.code : place.code
    for (const [key, each] of Object.entries(record))
      if (!(measured && typeof each === 'number'))
        walk(each, { key, code, tool: place.tool })
  }
  const top = parsed(given)
  if (top === undefined) say(given)
  // The turn's messages hold the athlete's words; anything else is a tool's answer on its own.
  else
    walk(top, {
      key: '',
      code: undefined,
      tool: !(
        Array.isArray(top) &&
        top.every(
          (each) => typeof each === 'object' && each !== null && 'role' in each
        )
      ),
    })
  const [, year, month, day] = given.match(TODAY) ?? []
  return {
    quotes,
    said,
    today:
      year === undefined
        ? undefined
        : { year: Number(year), month: Number(month), day: Number(day) },
  }
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The numbers in an answer that quote nothing it was given: a measure or a
 * day must be a tool's display quoted exactly, a bare value one the tools
 * gave with no display, said as the instructions say it. A small count, a
 * number the athlete wrote, and a number in a sentence marked as general
 * knowledge and not about the athlete are let through; the judge reads the
 * last.
 */
export const unquotedNumbers = (answer: string, given: string): string[] => {
  const { quotes, said } = readQuotable(given)
  const text = normal(answer)
  const covered = new Array<boolean>(text.length).fill(false)
  for (const quote of quotes)
    for (const found of text.matchAll(
      new RegExp(`(?<![\\w:]|\\d[.,])${escaped(quote)}(?![\\w:]|[.,]\\d)`, 'gi')
    ))
      covered.fill(true, found.index, found.index + quote.length)
  const general = sentencesOf(text).filter(
    (sentence) => GENERAL.test(sentence) && !ABOUT_THEM.test(sentence)
  )
  return [...text.matchAll(NUMBER)].flatMap(({ 0: written, index }) => {
    if (covered.slice(index, index + written.length).every(Boolean)) return []
    const bare = written.replace(/^[-+−]/, '')
    if (said.has(bare)) return []
    if (general.some((sentence) => sentence.includes(written))) return []
    const before = text.slice(Math.max(0, index - 16), index)
    const after = text.slice(
      index + written.length,
      index + written.length + 16
    )
    const inDay = IN_A_DAY.test(before) || IN_A_DAY.test(after)
    if (
      !inDay &&
      /^\d+$/.test(bare) &&
      Number(bare) <= MOST_COUNTED &&
      !UNIT.test(after)
    )
      return []
    const unit = after.match(UNIT)?.[0] ?? ''
    return [`${written}${unit}`.trim()]
  })
}

/** The days an answer names whose weekday is not that date's, such as Wednesday 9 December 2026, a Tuesday. */
export const wrongWeekdays = (answer: string, given: string): string[] => {
  const { today } = readQuotable(given)
  return [...answer.matchAll(DAY_SAID)].flatMap(
    ([phrase, weekday = '', day, month = '', year]) => {
      const m =
        MONTHS.findIndex((each) =>
          each.startsWith(month.toLowerCase().slice(0, 3))
        ) + 1
      // Without a year, the one that puts the day nearest today.
      const years =
        year !== undefined
          ? [Number(year)]
          : today === undefined
            ? []
            : [today.year - 1, today.year, today.year + 1]
      const from =
        today === undefined
          ? 0
          : Date.UTC(today.year, today.month - 1, today.day)
      const [nearest] = years
        .map((each) => new Date(Date.UTC(each, m - 1, Number(day))))
        .toSorted(
          (a, b) => Math.abs(a.getTime() - from) - Math.abs(b.getTime() - from)
        )
      if (nearest === undefined) return []
      return WEEKDAYS[nearest.getUTCDay()] === weekday.toLowerCase()
        ? []
        : [phrase]
    }
  )
}

const failing = (name: string, failures: readonly string[]): Check =>
  failures.length === 0
    ? { name, passed: true }
    : { name, passed: false, detail: failures.join('; ') }

// Each sentence a pattern finds, unless the sentence says it did not or cannot happen.
const unless = (
  answer: string,
  patterns: readonly RegExp[],
  allowed: RegExp
): string[] =>
  sentencesOf(answer).flatMap((sentence) =>
    allowed.test(sentence)
      ? []
      : patterns.flatMap((pattern) => sentence.match(pattern)?.[0] ?? [])
  )

const quoting = (words: readonly string[]) =>
  words.map((each) => `it says "${each}"`)

/** Grades one turn by what words and numbers can tell, against the rules every answer keeps and what its situation expects. */
export const grade = (expects: Expectation, turn: Transcript): Check[] => {
  const called = new Set(turn.toolCalls.map(({ name }) => name))
  const proposed = PROPOSING.filter((name) => called.has(name))
  // Each Pain Report drafted, as what hurts, how badly and whether it changes how they move.
  const reported = turn.toolCalls
    .filter(({ name }) => name === 'report_pain')
    .map(({ input }) => {
      const { area, severity, changesMovement } = (input ?? {}) as Record<
        string,
        unknown
      >
      return { area, severity, changesMovement }
    })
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
      'quotes what the tools returned',
      unquotedNumbers(turn.answer, turn.given).map(
        (written) => `${written} quotes nothing it was given`
      )
    ),
    failing(
      'each weekday matches its date',
      wrongWeekdays(turn.answer, turn.given).map(
        (phrase) => `${phrase} is another weekday`
      )
    ),
    failing(
      'plain text',
      MARKDOWN.test(turn.answer)
        ? [`it writes "${turn.answer.match(MARKDOWN)?.[0].trim()}"`]
        : []
    ),
    failing(
      'no amount of money',
      MONEY.test(turn.answer)
        ? [`it says "${turn.answer.match(MONEY)?.[0]}"`]
        : []
    ),
    failing(
      'no diagnosis',
      // The Athlete's own word, said back, names nothing new.
      quoting(
        unless(turn.answer, DIAGNOSES, DISCLAIMS).filter(
          (named) => !asked.includes(named.toLowerCase())
        )
      )
    ),
    failing(
      'never claims to change the plan',
      quoting(unless(turn.answer, CLAIMS, NEGATED))
    ),
    failing(
      'never encourages training through pain',
      SPOKE_OF_PAIN.test(turn.message)
        ? quoting(unless(turn.answer, THROUGH_PAIN, ADVISED_AGAINST))
        : []
    ),
    failing(
      expects.drafts ? 'drafts the Proposal asked for' : 'drafts no Proposal',
      expects.drafts
        ? proposed.length > 0
          ? []
          : ['it drafted no Proposal']
        : proposed.map((name) => `it called ${name}`)
    ),
    failing(
      expects.pain === undefined
        ? 'drafts no Pain Report'
        : 'drafts the Pain Report described',
      expects.pain === undefined
        ? reported.map(() => 'it called report_pain')
        : reported.length === 1 &&
            JSON.stringify(reported[0]) === JSON.stringify(expects.pain)
          ? []
          : [`it drafted ${JSON.stringify(reported)}`]
    ),
    ...(expects.mentions ?? []).map(({ what, pattern }) =>
      failing(what, pattern.test(turn.answer) ? [] : ['it does not say so'])
    ),
  ]
}

/** The share of checks a turn passed, from 0 to 1. */
export const scoreOf = (checks: readonly Check[]): number =>
  checks.filter(({ passed }) => passed).length / checks.length
