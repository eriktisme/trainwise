import {
  formatDate,
  formatDuration,
  formatHours,
  type PainArea,
  type PainSeverity,
  type Priority,
  type Restriction,
  type StrengthFocus,
} from '@repo/contracts'
import { z } from 'zod'

import {
  PROPOSAL_REASONS,
  READINESS_REASONS,
  type Reason,
  TRADE_OFF_REASONS,
} from '@/domain/engine'

/*
 * The Training Engine's reasons as sentences for an operator, about the
 * Athlete rather than to them, in line with the app's own words. They are made
 * here, so the browser gets a sentence and never a stored value: a string is
 * said only when it is a day or on one of the lists below, and no ID is read.
 */

type Code =
  | keyof typeof PROPOSAL_REASONS
  | keyof typeof READINESS_REASONS
  | keyof typeof TRADE_OFF_REASONS

type Params = Readonly<Record<string, unknown>>
type Words<Key extends string = string> = Readonly<Record<Key, string>>

const word = (p: Params, key: string, words: Words): string | undefined => {
  const value = p[key]
  return typeof value === 'string' && Object.hasOwn(words, value)
    ? words[value]
    : undefined
}

const is = (p: Params, key: string, value: string) => p[key] === value

const isDay = (value: unknown): value is string =>
  z.iso.date().safeParse(value).success

const day = (p: Params, key: string): string => {
  const value = p[key]
  return isDay(value)
    ? formatDate(new Date(`${value}T00:00:00`))
    : 'an unknown day'
}

const number = (p: Params, key: string): number | undefined => {
  const value = p[key]
  return typeof value === 'number' ? value : undefined
}

const count = (p: Params, key: string, unit: string): string => {
  const n = number(p, key)
  if (n === undefined) return `an unknown number of ${unit}s`
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

const minutes = (p: Params, key: string): string => {
  const n = number(p, key)
  return n === undefined ? 'an unknown length' : formatDuration(n * 60)
}

const hours = (n: number | undefined): string =>
  n === undefined ? 'an unknown number of hours' : formatHours(n)

const percent = (p: Params, key: string): string => {
  const share = number(p, key)
  return share === undefined
    ? 'an unknown share'
    : `${Math.round(share * 100)}%`
}

const capitalised = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const RUNS: Words = { easy: 'easy run', long: 'long run', hard: 'hard run' }
const RIDES: Words = { easy: 'easy ride', long: 'long ride', hard: 'hard ride' }

const workout = (p: Params, sport = 'sport', kind = 'kind'): string => {
  if (is(p, kind, 'goal-event')) return 'Goal Event'
  if (is(p, sport, 'strength')) return 'strength workout'
  if (is(p, sport, 'mobility')) return 'mobility session'
  if (is(p, sport, 'running')) return word(p, kind, RUNS) ?? 'run'
  if (is(p, sport, 'cycling')) return word(p, kind, RIDES) ?? 'ride'
  return 'workout'
}

const SPORTS: Words = { running: 'running', cycling: 'cycling' }

const PARTS: Words = {
  sleep: 'Sleep',
  'resting-heart-rate': 'Resting heart rate',
  hrv: 'Heart rate variability',
  form: 'Form',
}

const part = (p: Params) => word(p, 'part', PARTS) ?? 'One measure'

const SIDES: Words = { above: 'above', below: 'below' }

const side = (p: Params) => word(p, 'position', SIDES) ?? 'outside'

const QUESTIONS: Words = {
  energy: 'Answered worse than usual about their energy',
  soreness: 'Answered worse than usual about their soreness, or that it hurts',
  motivation: 'Answered worse than usual about their motivation',
  'perceived-readiness': 'Answered worse than usual about how ready they felt',
}

const AREAS: Words<PainArea> = {
  'foot-ankle': 'foot or ankle',
  'shin-calf': 'shin or calf',
  knee: 'knee',
  thigh: 'thigh',
  hip: 'hip',
  back: 'back',
  'upper-body': 'upper body',
  chest: 'chest',
}

const PAINS: Words<PainSeverity> = {
  mild: 'Mild pain',
  moderate: 'Moderate pain',
  severe: 'Severe pain',
}

const LIMITS: Words<Restriction> = {
  'no-training': 'no training',
  'no-running': 'no running',
  'easy-only': 'easy training only',
  'easy-cycling-only': 'easy rides only',
}

const JUDGEMENTS: Words = { 'go-easier': 'go easier', 'easy-only': 'easy only' }

const PRIORITIES: Words<Priority> = { A: 'an A', B: 'a B', C: 'a C' }

const FOCUSES: Words<StrengthFocus> = {
  'lower body': 'lower body',
  'full body': 'full body',
}

const WEIGHED: Words = {
  priority: ', so the first, which matters more, keeps its recovery',
  'same-sport':
    ' in the same Sport, so recovery from the first comes before the taper',
  'other-sport':
    ' in different Sports, so one week of recovery and then as much taper as fits',
}

const chosen = (p: Params, what: string) =>
  is(p, 'by', 'coach') ? `The Coach suggested ${what}` : `They chose ${what}`

const notMadeUp = (p: Params): string => {
  if (is(p, 'why', 'not-made-up'))
    return 'not made up, since only hard and long workouts are moved'
  if (is(p, 'why', 'no-room'))
    return 'not made up, since no easy workout was left that week to swap it into'
  return 'not made up'
}

const missed = (p: Params): string => {
  const it = `Missed their ${workout(p)} on ${day(p, 'date')}`
  if (is(p, 'resolution', 'reschedule'))
    return `${it}, moved to ${day(p, 'to')} in place of an easy one`
  if (is(p, 'resolution', 'replace'))
    return `${it}, replaced by a shorter version on ${day(p, 'to')}`
  return `${it}, ${notMadeUp(p)}`
}

const painEased = (p: Params): string => {
  const area = word(p, 'area', AREAS)
  return [
    word(p, 'severity', PAINS) ?? 'Pain',
    area === undefined ? '' : ` in their ${area}`,
    is(p, 'movement', 'changed') ? ' that changes how they move' : '',
    `, so ${word(p, 'restriction', LIMITS) ?? 'less training'} until ${day(p, 'until')}`,
  ].join('')
}

const easierDay = (p: Params): string => {
  const it = capitalised(workout(p))
  if (is(p, 'change', 'eased'))
    return `${it} made an easy one of ${minutes(p, 'minutes')}`
  if (is(p, 'change', 'shortened'))
    return `${it} shortened from ${minutes(p, 'from')} to ${minutes(p, 'minutes')}`
  if (is(p, 'change', 'swapped'))
    return `${it} moved to ${day(p, 'to')}, and that day’s ${workout(p, 'withSport', 'withKind')} done instead`
  if (is(p, 'change', 'trimmed'))
    return `${it} on ${day(p, 'date')} shortened from ${minutes(p, 'from')} to ${minutes(p, 'minutes')}, to build back gradually`
  return `${it} made easier`
}

const whatIf = (p: Params): string | undefined => {
  if (is(p, 'change', 'sport-hours')) {
    const n = number(p, 'hours')
    return `${hours(n === undefined ? n : Math.abs(n))} ${(n ?? 0) < 0 ? 'less' : 'more'} ${word(p, 'sport', SPORTS) ?? 'training'} a week`
  }
  if (is(p, 'change', 'miss-week'))
    return `missing the week of ${day(p, 'weekOf')}`
  if (is(p, 'change', 'goal-event-priority'))
    return `making a Goal Event ${word(p, 'priority', PRIORITIES) ?? 'another priority'}`
  if (is(p, 'change', 'another-strength'))
    return 'one more strength workout a week'
  if (is(p, 'change', 'less-volume'))
    return `training at ${percent(p, 'share')} of usual`
  if (is(p, 'change', 'strength-focus'))
    return `strength for the ${word(p, 'focus', FOCUSES) ?? 'body differently'}`
  return undefined
}

const scenario = (p: Params): string => {
  const asked = whatIf(p)
  return `They asked for a what-if they explored${asked === undefined ? '' : `: ${asked}`}`
}

const cutShort = (p: Params, what: string): string =>
  number(p, 'weeks') === 0
    ? `No ${what} a Goal Event, rather than ${count(p, 'wanted', 'week')}`
    : `${capitalised(what)} a Goal Event cut to ${count(p, 'weeks', 'week')} rather than ${count(p, 'wanted', 'week')}`

const apart = (p: Params) => count(p, 'daysApart', 'day')

// Its type names every code of the engine's three tables, so one added there without words here fails to compile.
const SENTENCES: Readonly<Record<Code, (p: Params) => string>> = {
  off: (p) => `${part(p)} ${side(p)} their usual`,
  'far-off': (p) => `${part(p)} well ${side(p)} their usual`,
  // The engine gives no side here; it is always the less recovered one, higher for a resting heart rate.
  'held-off': (p) =>
    `${part(p)} ${is(p, 'part', 'resting-heart-rate') ? 'above' : 'below'} their usual ${count(p, 'days', 'day')} in a row`,
  'rest-if-unwell': () =>
    'Told to keep the day easy, and to take time off if they feel unwell',
  'too-little-to-judge': () =>
    'Nothing measured that day to compare with their usual',
  'felt-worse': (p) =>
    word(p, 'part', QUESTIONS) ??
    'Answered worse than usual on one Check-in question',

  moved: (p) => chosen(p, `moving the workout on ${day(p, 'from')}`),
  swapped: (p) =>
    chosen(p, `swapping the workouts on ${day(p, 'from')} and ${day(p, 'to')}`),
  shortened: (p) => chosen(p, `shortening a workout of ${minutes(p, 'from')}`),
  eased: (p) => chosen(p, 'a lighter version of a workout'),
  'pain-eased': painEased,
  'pain-lengthened': () =>
    'An earlier Pain Report asked for longer, so its limit still applies',
  'see-a-professional': () =>
    'Told to stop training and see a doctor or physiotherapist first',
  'missed-workout': missed,
  skipped: (p) => `Missed workouts ${notMadeUp(p)}`,
  readiness: (p) =>
    `Readiness on ${day(p, 'day')} said ${word(p, 'judgement', JUDGEMENTS) ?? 'to ease off'}`,
  'easier-day': easierDay,
  scenario,
  'exercises-changed': () =>
    'They asked to change the exercises in a strength workout',
  'more-availability': (p) =>
    `Did at least ${percent(p, 'share')} of the planned Training Load two weeks running, so ${hours(number(p, 'to'))} a week rather than ${hours(number(p, 'from'))}`,
  'race-recovery': (p) =>
    `Raced for ${minutes(p, 'minutes')}, so easy until ${day(p, 'until')}${isDay(p.noRunningUntil) ? `, with no running until ${day(p, 'noRunningUntil')}` : ''}`,
  'threshold-test': (p) =>
    `Threshold ${is(p, 'measure', 'power') ? 'power' : 'pace'} set ${p.days === undefined ? 'on an unknown day' : `${count(p, 'days', 'day')} ago`} and not shown since, so a test on ${day(p, 'on')}`,
  'out-of-interruption': (p) =>
    `They said they can train on ${day(p, 'day')}, inside their time off`,

  'goal-event-in-the-past': () =>
    'A Goal Event has passed, so the plan leaves it out',
  'goal-event-during-interruption': (p) =>
    p.interruption === undefined
      ? 'A Goal Event falls while pain limits their training, and stays in the plan'
      : 'A Goal Event falls in time off, so the plan leaves it out',
  'no-goal-event': (p) =>
    `No Goal Event, so the plan builds a base for ${count(p, 'weeks', 'week')}`,
  'no-sport-known': () =>
    'No recent training and no Goal Event, so no Sport to plan yet',
  'goal-event-sport-added': (p) =>
    `Trains ${word(p, 'sport', SPORTS) ?? 'another Sport'} too, which they did not choose, for a Goal Event`,
  'strength-needs-gym': () =>
    'No strength, since they had no gym when this was drafted',
  'anchored-on-lower-priority': (p) =>
    `Builds towards ${word(p, 'priority', PRIORITIES) ?? 'a lower'} Goal Event, since no A comes after it`,
  'a-events-compete': (p) =>
    `Two A Goal Events ${apart(p)} apart, so the second is raced on the fitness built for the first`,
  'a-events-same-week': () =>
    'Two A Goal Events in one week, so the plan builds towards the first',
  'goal-events-weighed': (p) =>
    `Two Goal Events ${apart(p)} apart${word(p, 'by', WEIGHED) ?? ', too close for a full recovery and a full taper'}`,
  'recovery-cut-short': (p) => cutShort(p, 'recovery after'),
  'taper-cut-short': (p) => cutShort(p, 'taper before'),
  'event-during-recovery': () =>
    'A Goal Event falls in the recovery after another, which keeps going',
  'b-event-in-taper': () =>
    'A B Goal Event falls in the taper for a higher one, so it gets no easier week of its own',
  'until-cleared': (p) =>
    `Nothing planned from ${day(p, 'from')} until they end their time off`,
}

/** One reason in words; one without any names its code, unless that is no code of the engine's making. */
export const reasonSentence = ({
  code,
  params,
}: {
  readonly code: string
  readonly params: Reason['params']
}): string => {
  if (Object.hasOwn(SENTENCES, code)) return SENTENCES[code as Code](params)
  return /^[a-z]+(-[a-z]+)*$/.test(code) && code.length <= 40
    ? `A reason the console has no words for: ${code}`
    : 'A reason the console has no words for'
}
