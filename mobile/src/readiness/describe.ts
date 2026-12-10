import type { ReadinessPart } from '@repo/contracts'

import {
  formatChange,
  formatDuration,
  formatHeartRate,
  formatRecentDay,
  formatTime,
  formatWeekday,
} from '@/format/format'
import { dateOf } from '@/plan/days'

/*
 * Readiness in words: three words and never a score, each part set against
 * the Athlete's own Usual Range, and nothing that names an illness, as the
 * Readiness section of the engine README and PRODUCT.md section 7 ask.
 */

export type Judgement = 'ready' | 'go-easier' | 'easy-only'

export type PartName = 'sleep' | 'resting-heart-rate' | 'hrv' | 'form'

export type Quality = 'today' | 'earlier' | 'missing' | 'short-history'

type Position = 'within' | 'above' | 'below'

const JUDGEMENTS: readonly string[] = ['ready', 'go-easier', 'easy-only']

// In the order the screen lists them; a part a later engine adds is skipped until the phone knows it.
const PARTS: readonly PartName[] = [
  'sleep',
  'resting-heart-rate',
  'hrv',
  'form',
]

const QUALITIES: readonly string[] = [
  'today',
  'earlier',
  'missing',
  'short-history',
]

export const JUDGEMENT_WORDS: Readonly<Record<Judgement, string>> = {
  ready: 'Ready',
  'go-easier': 'Go easier',
  'easy-only': 'Easy only',
}

const JUDGEMENT_MEANS: Readonly<Record<Judgement, string>> = {
  ready: 'Train as planned.',
  'go-easier': 'Keep today’s hard parts gentler.',
  'easy-only': 'Keep today easy.',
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

export const UNWELL =
  'If you feel unwell, ease off and take time off until you feel better.'

/** A part's value as every screen shows it: "7 h 48", "50 bpm", "59 ms" or Form's "−17". */
export const formatPartValue = (part: PartName, value: number): string => {
  if (part === 'sleep') return formatDuration(value)
  if (part === 'resting-heart-rate') return formatHeartRate(value)
  if (part === 'hrv') return `${Math.round(value)} ms`
  return formatChange(value)
}

/** "44 to 49 bpm", "6 h 12 to 8 h 12" or "−29 to −18". */
export const formatUsualRange = (
  part: PartName,
  low: number,
  high: number
): string => {
  if (part === 'sleep')
    return `${formatDuration(low)} to ${formatDuration(high)}`
  if (part === 'form') return `${formatChange(low)} to ${formatChange(high)}`
  const unit = part === 'hrv' ? 'ms' : 'bpm'
  return `${Math.round(low)} to ${Math.round(high)} ${unit}`
}

const providerName = (provider: string): string =>
  provider === 'intervals.icu'
    ? 'Intervals.icu'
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
  /** The one word Home's grid shows, such as "higher", "usual", "Tuesday" or "9 more days". */
  readonly brief: string
  /** Whether the part counts against today: measured today, off on its less-recovered side. */
  readonly against: boolean
  /** The arrow beside a position, or undefined when it sits within its range or is not counted. */
  readonly arrow?: 'up' | 'down'
  /** Where it came from, such as "From Intervals.icu, last night". */
  readonly source: string
  /** What VoiceOver reads for the part, in one line. */
  readonly label: string
}

const sourceOf = (part: ReadinessPart, name: PartName, today: string) => {
  if (name === 'form')
    return 'Worked out by TrainWise from your Activities, as you woke'
  const from = `From ${providerName(part.provider ?? '')}`
  if (part.quality === 'earlier' && part.on !== null)
    return `${from}, ${formatRecentDay(dateOf(part.on), dateOf(today)).toLowerCase()}`
  return `${from}, ${name === 'sleep' ? 'last night' : 'this morning'}`
}

const partView = (
  part: ReadinessPart,
  name: PartName,
  today: string
): PartView => {
  const title = NAMES[name]
  const quality = part.quality as Quality
  if (part.value === null || quality === 'missing') {
    const words =
      name === 'hrv'
        ? 'No HRV in the last week. Not every watch measures it, so Readiness works from the other parts.'
        : name === 'form'
          ? 'No Activities yet to work Form out from.'
          : `No ${title.toLowerCase()} in the last week.`
    return {
      part: name,
      name: title,
      quality: 'missing',
      words,
      brief: 'none',
      against: false,
      source: '',
      label: `${title}: ${words}`,
    }
  }
  const value = formatPartValue(name, part.value)
  const source = sourceOf(part, name, today)
  if (quality === 'short-history' || part.usualRange === null) {
    const days =
      part.moreDays === 1 ? '1 more day' : `${part.moreDays} more days`
    const words = `Your usual range needs ${days} of values, so it is not counted yet.`
    return {
      part: name,
      name: title,
      quality: 'short-history',
      value,
      words,
      brief: days,
      against: false,
      source,
      label: `${title} ${value}. ${words}`,
    }
  }
  const { low, high } = part.usualRange
  const usual = `Usual ${formatUsualRange(name, low, high)}`
  const bar = { low, high, value: part.value }
  if (quality === 'earlier' && part.on !== null) {
    const day = formatWeekday(dateOf(part.on))
    const words = `From ${day}. Only this morning’s values count.`
    return {
      part: name,
      name: title,
      quality: 'earlier',
      value,
      bar,
      usual,
      words,
      brief: day,
      against: false,
      source,
      label: `${title} ${value}, from ${day}, not counted today. ${usual}.`,
    }
  }
  const position = (part.position ?? 'within') as Position
  const side = SIDES[name]
  const word = position === 'within' ? undefined : side[position]
  const words =
    word === undefined
      ? 'Within your usual range'
      : `${word[0]?.toUpperCase()}${word.slice(1)} than usual`
  return {
    part: name,
    name: title,
    quality: 'today',
    value,
    bar,
    usual,
    words,
    brief: word ?? 'usual',
    against: position === side.against,
    arrow:
      position === 'within' ? undefined : position === 'above' ? 'up' : 'down',
    source,
    label: `${title} ${value}, ${words.toLowerCase()}. ${usual}.`,
  }
}

const isPart = (part: string): part is PartName =>
  (PARTS as readonly string[]).includes(part)

/** Every part the phone knows, in the screen's order. */
export const partViews = (
  parts: readonly ReadinessPart[],
  today: string
): PartView[] =>
  PARTS.flatMap((name) => {
    const part = parts.find((each) => each.part === name)
    return part === undefined || !QUALITIES.includes(part.quality)
      ? []
      : [partView(part, name, today)]
  })

interface Reason {
  readonly code: string
  readonly params: Readonly<Record<string, string | number>>
}

const subject = (part: PartName) =>
  part === 'sleep'
    ? 'Your sleep'
    : `Your ${part === 'hrv' ? 'HRV' : NAMES[part].toLowerCase()}`

const sideWord = (part: PartName, position: unknown) =>
  SIDES[part][
    position === 'above' || position === 'below'
      ? position
      : SIDES[part].against
  ]

/** Each reason in a sentence; a held part's sentence takes in how far off it is today. */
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
    const side = sideWord(part, params.position)
    // Held and far off only ever on the side that counts against today.
    const against = SIDES[part].against
    if (code === 'held-off')
      lines.push(
        `${subject(part)} has been ${SIDES[part][against]} than usual for ${held.get(part) ?? 3} days${far.has(part) ? `, well ${against} it today` : ''}.`
      )
    else if (held.has(part)) continue
    else if (code === 'far-off')
      lines.push(
        `${subject(part)} ${verb} well ${params.position === 'above' ? 'above' : params.position === 'below' ? 'below' : against} its usual range.`
      )
    else if (code === 'off')
      lines.push(`${subject(part)} ${verb} ${side} than usual.`)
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
    }
  | {
      /** No sleep, resting heart rate or HRV at all, so the Athlete needs a source. */
      readonly kind: 'needs-wellness'
      readonly parts: readonly PartView[]
    }
  | {
      readonly kind: 'too-little'
      /** How many more days the soonest Usual Range needs, when one is on its way. */
      readonly moreDays?: number
      readonly parts: readonly PartView[]
    }

const WELLNESS_PARTS: readonly PartName[] = [
  'sleep',
  'resting-heart-rate',
  'hrv',
]

/** What the Readiness on the phone says, part by part, on `today`, the phone's YYYY-MM-DD. */
export const describeReadiness = (
  readiness: {
    readonly judgement: string | null
    readonly reasons: readonly Reason[]
    readonly parts: readonly ReadinessPart[]
  },
  today: string
): ReadinessView => {
  const parts = partViews(readiness.parts, today)
  const { judgement } = readiness
  if (judgement !== null && JUDGEMENTS.includes(judgement)) {
    const known = judgement as Judgement
    const reasons = reasonLines(readiness.reasons)
    const anyAgainst = parts.some((part) => part.against)
    return {
      kind: 'judged',
      judgement: known,
      word: JUDGEMENT_WORDS[known],
      means: JUDGEMENT_MEANS[known],
      reasons:
        known !== 'ready'
          ? reasons
          : anyAgainst
            ? [...reasons, 'One sign alone does not change the day.']
            : ['Nothing measured this morning counts against today.'],
      unwell: readiness.reasons.some(({ code }) => code === 'rest-if-unwell')
        ? UNWELL
        : undefined,
      parts,
    }
  }
  const wellness = parts.filter(({ part }) => WELLNESS_PARTS.includes(part))
  if (wellness.every(({ quality }) => quality === 'missing'))
    return { kind: 'needs-wellness', parts }
  const waits = readiness.parts
    .filter(
      ({ part, quality }) =>
        quality === 'short-history' && WELLNESS_PARTS.includes(part as PartName)
    )
    .map(({ moreDays }) => moreDays)
  return {
    kind: 'too-little',
    moreDays: waits.length === 0 ? undefined : Math.min(...waits),
    parts,
  }
}

/** "this morning" for today's Readiness, else the day it is from, such as "yesterday" or "Monday". */
export const readinessDay = (day: string, today: string): string =>
  day === today
    ? 'this morning'
    : formatRecentDay(dateOf(day), dateOf(today)).toLowerCase()

/** "Worked out at 06:40 this morning", or "on Monday" for an earlier day's. */
export const workedOutLine = (
  workedOutAt: Date,
  day: string,
  today: string
): string => {
  const when = readinessDay(day, today)
  return `Worked out at ${formatTime(workedOutAt)} ${day === today || when === 'yesterday' ? when : `on ${when[0]?.toUpperCase()}${when.slice(1)}`}`
}

/** The screen's three groups, so it is plain which parts made the judgement. */
export const groupParts = (parts: readonly PartView[]) => ({
  against: parts.filter(({ against }) => against),
  usual: parts.filter(
    ({ quality, against }) => quality === 'today' && !against
  ),
  notCounted: parts.filter(({ quality }) => quality !== 'today'),
})
