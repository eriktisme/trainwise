import { byText, type Day, dayNumber, dayOf } from './days'
import type {
  CheckInAnswer,
  CheckInQuestion,
  ReadinessInput,
  WellnessMeasure,
} from './inputs'

/*
 * Judges how ready the Athlete is to train today, from each part set against
 * their own usual range. It only ever says to ease off, never to add, and
 * names no illness. Its numbers live here rather than in rules.ts, since
 * they change no plan: our conservative defaults, read against the Athlete's
 * own rolling range as Plews and others (2013) read HRV.
 */

/** How many days before today make a part's usual range, as many as Fitness counts; the range is the default issue #170 recommended. */
export const USUAL_RANGE_DAYS = 42
/** How many of those days need a value before a usual range is shown. */
export const LEAST_USUAL_DAYS = 14
/** The usual range is the middle 80% of those days' values. */
const LOW_SHARE = 0.1
const HIGH_SHARE = 0.9
/** How old a value may be and still be shown, from an earlier day, rather than missing. */
export const EARLIER_DAYS = 7
/** How many days in a row a resting heart rate or HRV off its usual range counts as held. */
export const HELD_DAYS = 3
/** The Provider a part reads first when another has a value of the same day, as the product brief trusts it most; the default issue #178 recommended. */
const FIRST_PROVIDER = 'intervals.icu'
/**
 * How far apart two Providers' values of one day may be before they truly
 * disagree. HRV has none: Apple Health's is SDNN and Intervals.icu's RMSSD,
 * which are never compared, and two sources of one kind have no default yet.
 * A Provider can itself merge two devices, which cannot be told apart here.
 */
const DISAGREEING: Readonly<Partial<Record<WellnessMeasure, number>>> = {
  'sleep duration': 60 * 60,
  'resting heart rate': 5,
}

export type ReadinessPartName =
  | 'sleep'
  | 'resting-heart-rate'
  | 'hrv'
  | 'form'
  | CheckInQuestion

/** The order a Check-in's questions are asked and shown in. */
export const CHECK_IN_QUESTIONS: readonly CheckInQuestion[] = [
  'energy',
  'soreness',
  'motivation',
  'perceived-readiness',
]

interface PartRule {
  readonly part: ReadinessPartName
  /** Which side of the usual range means less recovered. */
  readonly worse: 'below' | 'above'
  /** The narrowest usual range, so a steady part never reads a change of a whole beat or a few minutes as off. */
  readonly floor: number
  /** Whether a departure held for several days counts on its own. */
  readonly holds: boolean
  /** Whether far off on its own is enough to go easier; one short night is not, by the owner's choice. */
  readonly farAlone: boolean
}

const WELLNESS_PARTS: readonly (PartRule & {
  /** In order of preference on the same day. */
  readonly measures: readonly WellnessMeasure[]
})[] = [
  {
    part: 'sleep',
    measures: ['sleep duration'],
    worse: 'below',
    floor: 30 * 60,
    holds: false,
    farAlone: false,
  },
  {
    part: 'resting-heart-rate',
    measures: ['resting heart rate'],
    worse: 'above',
    floor: 4,
    holds: true,
    farAlone: true,
  },
  {
    part: 'hrv',
    measures: ['hrv rmssd', 'hrv sdnn'],
    worse: 'below',
    floor: 5,
    holds: true,
    farAlone: true,
  },
]

const FORM: PartRule = {
  part: 'form',
  worse: 'below',
  floor: 5,
  holds: false,
  farAlone: true,
}

export type Judgement = 'ready' | 'go-easier' | 'easy-only'

/**
 * How far a part can be trusted today: measured today against a usual range,
 * only from an earlier day, missing, or measured today with too little
 * history for a usual range yet.
 */
export type DataQuality = 'today' | 'earlier' | 'missing' | 'short-history'

export interface UsualRange {
  readonly low: number
  readonly high: number
}

export interface ReadinessPart {
  readonly part: ReadinessPartName
  /** The measure the value is, or null for Form and a part with no value. */
  readonly measure: WellnessMeasure | null
  /** Where the value came from, or null for Form, which TrainWise works out from the Activities. */
  readonly provider: string | null
  readonly value: number | null
  /** The day the value is from; Form's is today, as the Athlete woke. */
  readonly on: Day | null
  readonly usualRange: UsualRange | null
  /** Where the value sits against the usual range, or null without both. */
  readonly position: 'within' | 'above' | 'below' | null
  readonly quality: DataQuality
  /** How many of the days before today have a value, out of USUAL_RANGE_DAYS. */
  readonly history: number
  /** How many more days of values a usual range needs; 0 once there is one. */
  readonly moreDays: number
  /** The Athlete's own answer, for a Check-in's part only. */
  readonly answer?: CheckInAnswer
  /** Another Provider's value of the same measure and day, only when the two truly disagree. */
  readonly disagreement?: Disagreement
}

interface Disagreement {
  readonly provider: string
  readonly value: number
}

export type ReadinessCode =
  /** A part sits outside its usual range on the side that means less recovered. */
  | 'off'
  /** By more than half the usual range's width. */
  | 'far-off'
  /** A resting heart rate or HRV off on each of the last few days. */
  | 'held-off'
  /** Ease off, and take time off if the Athlete feels unwell; never an illness's name. */
  | 'rest-if-unwell'
  /** No Wellness measured today against a usual range, so nothing is judged. */
  | 'too-little-to-judge'
  /** The Athlete answered a Check-in's question worse than usual, or that it hurts. */
  | 'felt-worse'

export interface ReadinessReason {
  readonly code: ReadinessCode
  readonly params: Readonly<Record<string, string | number>>
}

export interface Readiness {
  readonly day: Day
  /** Null when there is too little to judge, never a guess. */
  readonly judgement: Judgement | null
  readonly reasons: readonly ReadinessReason[]
  readonly parts: readonly ReadinessPart[]
}

interface Value {
  readonly day: number
  readonly value: number
  /** Another Provider's value of the same day that truly disagrees with this one. */
  readonly disagreement?: Disagreement
}

const round = (value: number) => Math.round(value * 10) / 10

/** The value at `share` of the sorted values, between the two nearest. */
const quantile = (sorted: readonly number[], share: number): number => {
  const at = share * (sorted.length - 1)
  const below = Math.floor(at)
  const above = Math.min(below + 1, sorted.length - 1)
  const low = sorted[below] ?? 0
  return low + ((sorted[above] ?? low) - low) * (at - below)
}

const positionOf = (value: number, range: UsualRange) =>
  value < range.low ? 'below' : value > range.high ? 'above' : 'within'

// Beyond the edge on the worse side, by how much, or null when not off.
const offBy = (value: number, range: UsualRange, rule: PartRule) => {
  const by = rule.worse === 'below' ? range.low - value : value - range.high
  return by > 0 ? by : null
}

// The range is already at least `floor` wide, so far off is past half of it.
const isFar = (by: number, range: UsualRange) =>
  by > (range.high - range.low) / 2

// The middle 80%, widened around its middle to at least `floor`, so a very steady part never reads a small change as off.
const usualRangeOf = (
  history: readonly number[],
  rule: PartRule
): UsualRange | null => {
  if (history.length < LEAST_USUAL_DAYS) return null
  const low = quantile(history, LOW_SHARE)
  const high = quantile(history, HIGH_SHARE)
  const middle = (low + high) / 2
  const half = Math.max(high - low, rule.floor) / 2
  return { low: round(middle - half), high: round(middle + half) }
}

interface Judged {
  readonly part: ReadinessPart
  readonly reasons: readonly ReadinessReason[]
  readonly off: boolean
  readonly far: boolean
  readonly held: boolean
  readonly rule: PartRule
}

/** One part, from its values of the window, each on its own day; a value from an earlier day is shown but never judged. */
const judgePart = (
  rule: PartRule,
  source: { measure: WellnessMeasure; provider: string } | null,
  values: readonly Value[],
  today: number
): Judged => {
  const byDay = new Map(values.map(({ day, value }) => [day, value]))
  const history = values
    .filter(({ day }) => day < today && day >= today - USUAL_RANGE_DAYS)
    .map(({ value }) => value)
    .toSorted((a, b) => a - b)
  const usualRange = usualRangeOf(history, rule)
  const latest = values
    .filter(({ day }) => day <= today && day >= today - EARLIER_DAYS)
    .toSorted((a, b) => b.day - a.day)[0]
  const quality: DataQuality =
    latest === undefined
      ? 'missing'
      : latest.day !== today
        ? 'earlier'
        : usualRange === null
          ? 'short-history'
          : 'today'
  const part: ReadinessPart = {
    part: rule.part,
    measure: source?.measure ?? null,
    provider: source?.provider ?? null,
    value: latest?.value ?? null,
    on: latest === undefined ? null : dayOf(latest.day),
    usualRange: latest === undefined ? null : usualRange,
    position:
      latest === undefined || usualRange === null
        ? null
        : positionOf(latest.value, usualRange),
    quality,
    history: history.length,
    moreDays: Math.max(0, LEAST_USUAL_DAYS - history.length),
    ...(latest?.disagreement === undefined
      ? {}
      : { disagreement: latest.disagreement }),
  }
  if (quality !== 'today' || usualRange === null || latest === undefined)
    return { part, reasons: [], off: false, far: false, held: false, rule }
  const by = offBy(latest.value, usualRange, rule)
  const far = by !== null && isFar(by, usualRange)
  // Each of the last few days off, against today's usual range, with no day missing.
  const held =
    rule.holds &&
    Array.from({ length: HELD_DAYS }, (_, back) =>
      byDay.get(today - back)
    ).every(
      (value) => value !== undefined && offBy(value, usualRange, rule) !== null
    )
  const reasons: ReadinessReason[] =
    by === null
      ? []
      : [
          {
            code: far ? 'far-off' : 'off',
            params: { part: rule.part, position: part.position ?? '' },
          },
        ]
  if (held)
    reasons.push({
      code: 'held-off',
      params: { part: rule.part, days: HELD_DAYS },
    })
  return { part, reasons, off: by !== null, far, held, rule }
}

/**
 * The Provider and measure a part reads, so its values and Usual Range come
 * from one source, since two devices often differ steadily and a mixed range
 * would read a usual morning as off: the one with the newest plausible value; on the same day
 * the one with a Usual Range, so Readiness never goes blank while a source
 * can judge, then Intervals.icu, as the product brief trusts it most, then
 * the most history, the preferred measure, and the Provider's name last,
 * only so the choice never depends on the input's order.
 */
const sourceOf = (
  readings: ReadinessInput['wellness'],
  measures: readonly WellnessMeasure[],
  today: number
) => {
  const sources = new Map<
    string,
    {
      measure: WellnessMeasure
      provider: string
      newest: number
      history: number
    }
  >()
  for (const { day, measure, provider } of readings) {
    if (!measures.includes(measure)) continue
    const key = `${provider}\n${measure}`
    const n = dayNumber(day)
    const source = sources.get(key) ?? {
      measure,
      provider,
      newest: n,
      history: 0,
    }
    sources.set(key, {
      ...source,
      newest: Math.max(source.newest, n),
      history: source.history + (n < today ? 1 : 0),
    })
  }
  const ranged = (history: number) => (history >= LEAST_USUAL_DAYS ? 1 : 0)
  const first = (provider: string) => (provider === FIRST_PROVIDER ? 1 : 0)
  const [chosen] = [...sources.values()].toSorted(
    (a, b) =>
      b.newest - a.newest ||
      ranged(b.history) - ranged(a.history) ||
      first(b.provider) - first(a.provider) ||
      b.history - a.history ||
      measures.indexOf(a.measure) - measures.indexOf(b.measure) ||
      byText(a.provider, b.provider)
  )
  return chosen === undefined
    ? null
    : { measure: chosen.measure, provider: chosen.provider }
}

/**
 * The source's values, each with the first other Provider's value of the
 * same measure and day that truly disagrees with it; HRV has no threshold.
 */
const valuesOf = (
  readings: ReadinessInput['wellness'],
  source: { measure: WellnessMeasure; provider: string }
): Value[] => {
  const apart = DISAGREEING[source.measure]
  const same = readings.filter(({ measure }) => measure === source.measure)
  return same
    .filter(({ provider }) => provider === source.provider)
    .map(({ day, value }) => {
      const other =
        apart === undefined
          ? undefined
          : same
              .filter(
                (each) =>
                  each.day === day &&
                  each.provider !== source.provider &&
                  Math.abs(each.value - value) > apart
              )
              .toSorted((a, b) => byText(a.provider, b.provider))[0]
      return {
        day: dayNumber(day),
        value,
        ...(other === undefined
          ? {}
          : { disagreement: { provider: other.provider, value: other.value } }),
      }
    })
}

// Each answer is a part of its own, shown with the answer, judged by `judgeReadiness` as a whole.
const answerPartsOf = (input: ReadinessInput, today: number): ReadinessPart[] =>
  CHECK_IN_QUESTIONS.flatMap((question) => {
    const answered = input.checkIn?.find((each) => each.question === question)
    return answered === undefined
      ? []
      : [
          {
            part: question,
            measure: null,
            provider: null,
            value: null,
            on: dayOf(today),
            usualRange: null,
            position: null,
            quality: 'today' as const,
            history: 0,
            moreDays: 0,
            answer: answered.answer,
          },
        ]
  })

const FELT_WORSE: ReadonlySet<string> = new Set(['worse', 'it-hurts'])

/** How ready the Athlete is to train today, part by part, against their own usual range. */
export const judgeReadiness = (input: ReadinessInput): Readiness => {
  const today = dayNumber(input.today)
  const inWindow = input.wellness.filter(({ day, plausible }) => {
    const n = dayNumber(day)
    return plausible && n <= today && n >= today - USUAL_RANGE_DAYS
  })
  const wellness = WELLNESS_PARTS.map((rule) => {
    const source = sourceOf(inWindow, rule.measures, today)
    return judgePart(
      rule,
      source,
      source === null ? [] : valuesOf(inWindow, source),
      today
    )
  })
  // Form at the end of a day is what the Athlete wakes into the next.
  const form = judgePart(
    FORM,
    null,
    input.form.map((each) => ({
      day: dayNumber(each.day) + 1,
      value: each.form,
    })),
    today
  )
  const all = [...wellness, form]
  const answers = answerPartsOf(input, today)
  const parts = [...all.map(({ part }) => part), ...answers]
  if (!wellness.some(({ part }) => part.quality === 'today'))
    return {
      day: input.today,
      judgement: null,
      reasons: [{ code: 'too-little-to-judge', params: {} }],
      parts,
    }
  const measuredOff = all.filter((judged) => judged.off).length
  // Feeling worse, however many answers say so, adds one part off, and only to a part measured off: it never decides alone.
  const felt =
    measuredOff > 0
      ? answers.filter(({ answer }) => FELT_WORSE.has(answer ?? ''))
      : []
  const off = measuredOff + (felt.length > 0 ? 1 : 0)
  const far = all.filter((judged) => judged.far).length
  const held = all.some((judged) => judged.held)
  const farAlone = all.some((judged) => judged.far && judged.rule.farAlone)
  // One sign alone, which one day in ten brings by chance, is not enough, unless it is far off or held.
  const judgement: Judgement =
    held || off >= 3 || far >= 2
      ? 'easy-only'
      : off >= 2 || farAlone
        ? 'go-easier'
        : 'ready'
  return {
    day: input.today,
    judgement,
    reasons: [
      ...all.flatMap(({ reasons }) => reasons),
      ...felt.map(({ part }) => ({
        code: 'felt-worse' as const,
        params: { part },
      })),
      ...(held ? [{ code: 'rest-if-unwell' as const, params: {} }] : []),
    ],
    parts,
  }
}
