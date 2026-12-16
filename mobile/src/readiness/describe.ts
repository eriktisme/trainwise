import type { ReadinessPart } from '@repo/contracts'

import {
  formatPartValue,
  formatRecentDay,
  formatTime,
  formatUsualRange,
  type MeasuredPart,
} from '@/format/format'
import { dateOf, dayOf } from '@/plan/days'

/*
 * Readiness in words: three words and never a score, each part set against
 * the Athlete's own Usual Range, and nothing that names an illness, as the
 * Readiness section of the engine README and PRODUCT.md section 7 ask.
 */

export type Judgement = 'ready' | 'go-easier' | 'easy-only'

export type PartName = MeasuredPart

/** `other` is a quality a later engine sends that this phone has no words for; it is never counted. */
export type Quality =
  | 'today'
  | 'earlier'
  | 'missing'
  | 'short-history'
  | 'other'

type Position = 'within' | 'above' | 'below'

const JUDGEMENTS: readonly string[] = ['ready', 'go-easier', 'easy-only']

// In the order the screen lists them; a part a later engine adds is skipped until the phone knows it.
const PARTS: readonly PartName[] = [
  'sleep',
  'resting-heart-rate',
  'hrv',
  'form',
]

export const JUDGEMENT_WORDS: Readonly<Record<Judgement, string>> = {
  ready: 'Ready',
  'go-easier': 'Go easier',
  'easy-only': 'Easy only',
}

/** What today holds in the Season Plan: Workouts, nothing planned, or no plan to go by. */
export type TodayPlanned = 'training' | 'nothing' | 'no-plan'

// What the judgement means for today's training; with nothing planned there is no training to advise on, so it says so.
const JUDGEMENT_MEANS: Readonly<
  Record<TodayPlanned, Readonly<Record<Judgement, string>>>
> = {
  training: {
    ready: 'Train as planned.',
    'go-easier': 'Keep today’s hard parts gentler.',
    'easy-only': 'Keep today easy.',
  },
  nothing: {
    ready: 'Nothing planned today.',
    'go-easier': 'Nothing planned today.',
    'easy-only': 'Nothing planned today.',
  },
  'no-plan': {
    ready: 'Train as you like.',
    'go-easier': 'Keep today’s hard parts gentler.',
    'easy-only': 'Keep today easy.',
  },
}

const NAMES: Readonly<Record<PartName, string>> = {
  sleep: 'Sleep',
  'resting-heart-rate': 'Resting heart rate',
  hrv: 'HRV',
  form: 'Form',
}

// What each side of the Usual Range means for the part, in a word, and which side counts against today.
const SIDES: Readonly<
  Record<PartName, { below: string; above: string; against: 'above' | 'below' }>
> = {
  sleep: { below: 'shorter', above: 'longer', against: 'below' },
  'resting-heart-rate': { below: 'lower', above: 'higher', against: 'above' },
  hrv: { below: 'lower', above: 'higher', against: 'below' },
  form: { below: 'more tired', above: 'fresher', against: 'below' },
}

export type Question =
  | 'energy'
  | 'soreness'
  | 'motivation'
  | 'perceived-readiness'

// In the order the engine asks them; a question a later engine adds is skipped until the phone has words for it.
const QUESTIONS: readonly Question[] = [
  'energy',
  'soreness',
  'motivation',
  'perceived-readiness',
]

const QUESTION_NAMES: Readonly<Record<Question, string>> = {
  energy: 'Energy',
  soreness: 'Soreness',
  motivation: 'Motivation',
  'perceived-readiness': 'How ready you feel',
}

// The Athlete's own answer in their words, never as something measured.
const SAID: Readonly<Record<Question, Readonly<Record<string, string>>>> = {
  energy: {
    worse: 'You said your energy is lower than usual',
    usual: 'You said your energy is as usual',
    better: 'You said your energy is higher than usual',
  },
  soreness: {
    worse: 'You said you are more sore than usual',
    'it-hurts': 'You said something hurts',
    usual: 'You said you are as sore as usual',
    better: 'You said you are less sore than usual',
  },
  motivation: {
    worse: 'You said you feel less motivated than usual',
    usual: 'You said you feel as motivated as usual',
    better: 'You said you feel more motivated than usual',
  },
  'perceived-readiness': {
    worse: 'You said you feel worse than usual',
    usual: 'You said you feel as you usually do',
    better: 'You said you feel better than usual',
  },
}

// Home's words, the same as the Check-in's choices, so one answer reads one way.
const BRIEF: Readonly<Record<Question, Readonly<Record<string, string>>>> = {
  energy: {
    worse: 'you said lower',
    usual: 'you said as usual',
    better: 'you said higher',
  },
  soreness: {
    worse: 'you said more sore',
    'it-hurts': 'you said it hurts',
    usual: 'you said as usual',
    better: 'you said less sore',
  },
  motivation: {
    worse: 'you said lower',
    usual: 'you said as usual',
    better: 'you said higher',
  },
  'perceived-readiness': {
    worse: 'you said worse',
    usual: 'you said as usual',
    better: 'you said better',
  },
}

const FELT_WORSE: ReadonlySet<string> = new Set(['worse', 'it-hurts'])

export interface AnswerView {
  readonly question: Question
  readonly name: string
  /** "You said your energy is lower than usual", as the Athlete answered. */
  readonly said: string
  /** Home's word for it, such as "you said lower". */
  readonly brief: string
  /** Whether it counted against today, which it does only beside a part measured off. */
  readonly counted: boolean
}

export const isQuestion = (part: string): part is Question =>
  (QUESTIONS as readonly string[]).includes(part)

/** The Athlete's Check-in answers among the parts, in the order asked, each in their own words. */
export const answerViews = (
  parts: readonly ReadinessPart[],
  reasons: readonly {
    readonly code: string
    readonly params: Readonly<Record<string, string | number>>
  }[]
): AnswerView[] =>
  QUESTIONS.flatMap((question) => {
    const answer = parts.find((each) => each.part === question)?.answer
    const said = answer === undefined ? undefined : SAID[question][answer]
    if (answer === undefined || said === undefined) return []
    return [
      {
        question,
        name: QUESTION_NAMES[question],
        said,
        brief: BRIEF[question][answer] ?? 'you said as usual',
        counted: reasons.some(
          ({ code, params }) =>
            code === 'felt-worse' && params.part === question
        ),
      },
    ]
  })

export const UNWELL =
  'If you feel unwell, ease off and take time off until you feel better.'

export { formatPartValue, formatUsualRange }

const providerName = (provider: string): string =>
  provider === 'intervals.icu'
    ? 'Intervals.icu'
    : provider === 'apple health'
      ? 'Apple Health'
      : provider === 'synthetic'
        ? 'the simulated season'
        : provider

export interface PartView {
  readonly part: PartName
  readonly name: string
  readonly quality: Quality
  /** The value in words, or undefined for a missing part. */
  readonly value?: string
  /** The Usual Range and the value for the range bar, when there is a range to draw it on. */
  readonly bar?: {
    readonly low: number
    readonly high: number
    readonly value: number
  }
  /** "Usual 44 to 49 bpm". */
  readonly usual?: string
  /** "Higher than usual", "Within your usual range", or why it is not counted. */
  readonly words: string
  /** Home's word for it, such as "higher, counts", "usual", "Tuesday" or "9 more days". */
  readonly brief: string
  /** Whether the part counts against today: judged, measured today, off on its less-recovered side. */
  readonly against: boolean
  /** The arrow beside a position, or undefined when it sits within its range or is not counted. */
  readonly arrow?: 'up' | 'down'
  /** Where it came from, such as "From Intervals.icu, last night". */
  readonly source: string
  /** What VoiceOver reads for the part, in one line. */
  readonly label: string
}

/** "today" and "yesterday" in a sentence, and a weekday or a date as it is. */
export const recentDay = (day: string, today: string): string => {
  const said = formatRecentDay(dateOf(day), dateOf(today))
  return said === 'Today' || said === 'Yesterday' ? said.toLowerCase() : said
}

/** "this morning", "yesterday morning" or "Monday morning": the morning Readiness was judged. */
export const morningOf = (day: string, today: string): string =>
  day === today ? 'this morning' : `${recentDay(day, today)} morning`

/** The day the phone shows Readiness against: today, or Readiness's own day when the phone's clock is behind it. */
export const shownToday = (day: string, today: string): string =>
  day > today ? day : today

const sourceOf = (
  part: ReadinessPart,
  name: PartName,
  day: string,
  today: string
) => {
  if (name === 'form')
    return 'Worked out by TrainWise from your Activities, as you woke'
  const from = `From ${providerName(part.provider ?? '')}`
  // Two sources far apart is said, never settled silently, as PRODUCT.md section 11 asks.
  const other = part.disagreement
  const differs =
    other === undefined
      ? ''
      : `. ${providerName(other.provider)} recorded ${formatPartValue(name, other.value)}, quite different`
  if (part.quality === 'earlier' && part.on !== null)
    return `${from}, ${recentDay(part.on, today)}${differs}`
  if (day !== today) return `${from}, for ${morningOf(day, today)}${differs}`
  return `${from}, ${name === 'sleep' ? 'last night' : 'this morning'}${differs}`
}

const partView = (
  part: ReadinessPart,
  name: PartName,
  { day, today, judged }: { day: string; today: string; judged: boolean }
): PartView => {
  const title = NAMES[name]
  const quality = part.quality
  if (quality === 'missing' || part.value === null) {
    const words =
      quality !== 'missing'
        ? `Not counted ${morningOf(day, today)}.`
        : name === 'hrv'
          ? 'No HRV in the last week. Not every watch measures it, so Readiness works from the other parts.'
          : name === 'form'
            ? 'No Activities yet to work Form out from.'
            : `No ${title.toLowerCase()} in the last week.`
    return {
      part: name,
      name: title,
      quality: quality === 'missing' ? 'missing' : 'other',
      words,
      brief: 'none',
      against: false,
      source: '',
      label: `${title}: ${words}`,
    }
  }
  const value = formatPartValue(name, part.value)
  const source = sourceOf(part, name, day, today)
  const range = part.usualRange
  const usual =
    range === null
      ? undefined
      : `Usual ${formatUsualRange(name, range.low, range.high)}`
  const bar =
    range === null
      ? undefined
      : { low: range.low, high: range.high, value: part.value }
  // Before the history check, so an earlier value always keeps its day.
  if (quality === 'earlier' && part.on !== null) {
    const on = recentDay(part.on, today)
    const words = `From ${on}. Only ${morningOf(day, today)}’s values count.`
    return {
      part: name,
      name: title,
      quality: 'earlier',
      value,
      bar,
      usual,
      words,
      brief: on,
      against: false,
      source,
      label:
        `${title} ${value}, from ${on}, not counted. ${usual ?? ''}`.trim(),
    }
  }
  if (quality === 'short-history' || range === null) {
    const days =
      part.moreDays === 1 ? '1 more day' : `${part.moreDays} more days`
    const words = `Your usual range needs ${days} of values, so it is not counted yet.`
    return {
      part: name,
      name: title,
      quality: quality === 'short-history' ? 'short-history' : 'other',
      value,
      words,
      brief: days,
      against: false,
      source,
      label: `${title} ${value}. ${words}`,
    }
  }
  if (quality !== 'today') {
    const words = `Not counted ${morningOf(day, today)}.`
    return {
      part: name,
      name: title,
      quality: 'other',
      value,
      words,
      brief: 'not counted',
      against: false,
      source,
      label: `${title} ${value}. ${words}`,
    }
  }
  const position = (part.position ?? 'within') as Position
  const side = SIDES[name]
  const word = position === 'within' ? undefined : side[position]
  const words =
    word === undefined
      ? 'Within your usual range'
      : `${word[0]?.toUpperCase()}${word.slice(1)} than usual`
  // With no judgement nothing counts, so a part off still reads as neutral.
  const against = judged && position === side.against
  return {
    part: name,
    name: title,
    quality: 'today',
    value,
    bar,
    usual,
    words,
    brief: against ? `${word}, counts` : (word ?? 'usual'),
    against,
    arrow:
      position === 'within' ? undefined : position === 'above' ? 'up' : 'down',
    source,
    label: `${title} ${value}, ${words.toLowerCase()}${against ? ', counts against the day' : ''}. ${usual}`,
  }
}

export const isPart = (part: string): part is PartName =>
  (PARTS as readonly string[]).includes(part)

/** Every part the phone knows, in the screen's order. */
export const partViews = (
  parts: readonly ReadinessPart[],
  context: { day: string; today: string; judged: boolean }
): PartView[] =>
  PARTS.flatMap((name) => {
    const part = parts.find((each) => each.part === name)
    return part === undefined ? [] : [partView(part, name, context)]
  })

interface Reason {
  readonly code: string
  readonly params: Readonly<Record<string, string | number>>
}

// HRV and Form keep their capitals in a sentence, Form because GLOSSARY.md names it as a term.
const subject = (part: PartName) =>
  `Your ${part === 'hrv' || part === 'form' ? NAMES[part] : NAMES[part].toLowerCase()}`

const sideWord = (part: PartName, position: unknown) =>
  SIDES[part][
    position === 'above' || position === 'below'
      ? position
      : SIDES[part].against
  ]

const KNOWN_REASONS: ReadonlySet<string> = new Set([
  'off',
  'far-off',
  'held-off',
  'felt-worse',
  'rest-if-unwell',
  'too-little-to-judge',
])

/** Each measured reason in a sentence; a held part's sentence takes in how far off it is today. */
export const reasonLines = (reasons: readonly Reason[]): string[] => {
  const held = new Map<PartName, number>()
  const far = new Set<PartName>()
  for (const { code, params } of reasons) {
    const part = String(params.part)
    if (!isPart(part)) continue
    if (code === 'held-off') held.set(part, Number(params.days))
    if (code === 'far-off') far.add(part)
  }
  const lines: string[] = []
  for (const { code, params } of reasons) {
    const part = String(params.part)
    if (!isPart(part)) continue
    const verb = part === 'sleep' ? 'was' : 'is'
    // Held and far off only ever on the side that counts against today.
    const against = SIDES[part].against
    const edge = `well ${against} its usual range`
    if (code === 'held-off')
      lines.push(
        `${subject(part)} has been ${SIDES[part][against]} than usual for ${held.get(part) ?? 3} days${far.has(part) ? `, and is ${edge} today` : ''}.`
      )
    else if (held.has(part)) continue
    else if (code === 'far-off')
      lines.push(
        `${subject(part)} ${verb} well ${params.position === 'above' || params.position === 'below' ? params.position : against} its usual range.`
      )
    else if (code === 'off')
      lines.push(
        `${subject(part)} ${verb} ${sideWord(part, params.position)} than usual.`
      )
  }
  return lines
}

export type ReadinessView =
  | {
      readonly kind: 'judged'
      readonly judgement: Judgement
      readonly word: string
      readonly means: string
      readonly reasons: readonly string[]
      /** Set when a part is held off: easing off and time off, never an illness. */
      readonly unwell?: string
      readonly parts: readonly PartView[]
      readonly answers: readonly AnswerView[]
    }
  | {
      /** No sleep, resting heart rate or HRV at all, so the Athlete needs a source. */
      readonly kind: 'needs-wellness'
      readonly parts: readonly PartView[]
      readonly answers: readonly AnswerView[]
    }
  | {
      readonly kind: 'too-little'
      /** How many more days the soonest Usual Range needs, when one is on its way. */
      readonly moreDays?: number
      /** The Wellness parts the watch sends, in words, such as "sleep and resting heart rate". */
      readonly sends: string
      readonly parts: readonly PartView[]
      readonly answers: readonly AnswerView[]
    }

const WELLNESS_PARTS: readonly PartName[] = [
  'sleep',
  'resting-heart-rate',
  'hrv',
]

const listed = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/**
 * What the Readiness on the phone says, part by part. `today` is the phone's
 * YYYY-MM-DD, or Readiness's own day when that is later, as `shownToday` gives.
 */
export const describeReadiness = (
  readiness: {
    readonly day: string
    readonly judgement: string | null
    readonly reasons: readonly Reason[]
    readonly parts: readonly ReadinessPart[]
  },
  today: string,
  planned: TodayPlanned
): ReadinessView => {
  const { judgement, day } = readiness
  const judged = judgement !== null && JUDGEMENTS.includes(judgement)
  const parts = partViews(readiness.parts, { day, today, judged })
  const answers = answerViews(readiness.parts, readiness.reasons)
  if (judged) {
    const known = judgement as Judgement
    const felt = answers.filter(({ counted }) => counted)
    // How the Athlete feels counts once, however many answers say so, and only beside a part measured off.
    const feltLine =
      felt.length === 0
        ? []
        : [
            `${felt.map(({ said }, index) => (index === 0 ? said : said.replace(/^You said /, ''))).join(', and ')}, which counts once, beside what was measured.`,
          ]
    const unknown =
      known !== 'ready' &&
      readiness.reasons.some(({ code }) => !KNOWN_REASONS.has(code))
        ? ['Another sign counted too, which a newer version of the app shows.']
        : []
    const reasons = [...reasonLines(readiness.reasons), ...feltLine, ...unknown]
    const anyAgainst = parts.some((part) => part.against)
    const worseAlone =
      felt.length === 0 &&
      readiness.parts.some(
        ({ part, answer }) =>
          isQuestion(part) && answer !== undefined && FELT_WORSE.has(answer)
      )
    const aloneLine = worseAlone
      ? [
          'How you said you feel counts only beside something measured off, so it does not change the day on its own.',
        ]
      : []
    return {
      kind: 'judged',
      judgement: known,
      word: JUDGEMENT_WORDS[known],
      means: JUDGEMENT_MEANS[planned][known],
      reasons:
        known !== 'ready'
          ? reasons
          : anyAgainst
            ? [
                ...reasons,
                'One sign alone does not change the day.',
                ...aloneLine,
              ]
            : [
                `Nothing measured ${morningOf(day, today)} counts against the day.`,
                ...aloneLine,
              ],
      unwell: readiness.reasons.some(({ code }) => code === 'rest-if-unwell')
        ? UNWELL
        : undefined,
      parts,
      answers,
    }
  }
  const wellness = parts.filter(({ part }) => WELLNESS_PARTS.includes(part))
  if (wellness.every(({ quality }) => quality === 'missing'))
    return { kind: 'needs-wellness', parts, answers }
  const waits = readiness.parts
    .filter(
      ({ part, quality }) =>
        quality === 'short-history' && WELLNESS_PARTS.includes(part as PartName)
    )
    .map(({ moreDays }) => moreDays)
  return {
    kind: 'too-little',
    moreDays: waits.length === 0 ? undefined : Math.min(...waits),
    sends: listed(
      wellness
        .filter(({ quality }) => quality !== 'missing')
        .map(({ part, name }) => (part === 'hrv' ? name : name.toLowerCase()))
    ),
    parts,
    answers,
  }
}

/** "this morning" for today's Readiness, else the day it is from, such as "yesterday" or "Monday". */
export const readinessDay = (day: string, today: string): string =>
  day === today ? 'this morning' : recentDay(day, today)

// From 05:00, so an hour after midnight reads "today" rather than "this morning".
const partOfDay = (hour: number): string =>
  hour < 5
    ? 'today'
    : hour < 12
      ? 'this morning'
      : hour < 18
        ? 'this afternoon'
        : 'this evening'

/** "Worked out at 20:17 this evening", "… yesterday", or "… on Monday": the phone's own day and hour of it. */
export const workedOutLine = (workedOutAt: Date, today: string): string => {
  const day = dayOf(workedOutAt)
  const at = `Worked out at ${formatTime(workedOutAt)}`
  if (day >= today) return `${at} ${partOfDay(workedOutAt.getHours())}`
  const when = recentDay(day, today)
  return `${at} ${when === 'yesterday' ? when : `on ${when}`}`
}

/**
 * The screen's groups, so it is plain which parts made the judgement; with
 * no judgement, nothing counted, so the measured parts stand together.
 */
export const groupParts = (parts: readonly PartView[], judged: boolean) => ({
  against: parts.filter(({ against }) => against),
  usual: judged
    ? parts.filter(({ quality, against }) => quality === 'today' && !against)
    : [],
  measured: judged ? [] : parts.filter(({ quality }) => quality === 'today'),
  notCounted: parts.filter(({ quality }) => quality !== 'today'),
})
