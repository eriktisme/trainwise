import type {
  InterruptionType,
  PlannedTradeOff,
  Priority,
} from '@repo/contracts'

import { formatDayOfYear } from '@/format/format'

import { dateOf } from './days'

/** What a trade-off names, as the phone holds it. */
export interface TradeOffFacts {
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    readonly date: string
  }[]
  readonly timeOff: readonly {
    readonly id: string
    readonly type: InterruptionType
    readonly startsOn: string
  }[]
  /** YYYY-MM-DD. */
  readonly today: string
}

const SPORT_WORDS: Readonly<Record<string, string>> = {
  running: 'running',
  cycling: 'cycling',
}

const TIME_OFF_WORDS: Readonly<Record<InterruptionType, string>> = {
  holiday: 'holiday',
  travel: 'travel',
  busy: 'busy time',
  illness: 'illness',
  injury: 'injury',
  surgery: 'surgery',
}

const PRIORITY_WORDS: Readonly<Record<Priority, string>> = {
  A: 'an A',
  B: 'a B',
  C: 'a C',
}

const weeks = (n: number) => (n === 1 ? '1 week' : `${n} weeks`)

type Params = PlannedTradeOff['params']

const text = (params: Params, key: string) => String(params[key] ?? '')
const count = (params: Params, key: string) => Number(params[key] ?? 0)

/**
 * What the Draft gave up and why, one sentence each, in the engine's order.
 * A trade-off this build has no words for is left out, and one naming a Goal
 * Event or time off since removed still reads, without its name.
 */
export const tradeOffLines = (
  tradeOffs: readonly PlannedTradeOff[],
  { goalEvents, timeOff, today }: TradeOffFacts
): string[] => {
  const day = (date: string) => formatDayOfYear(dateOf(date), dateOf(today))
  const event = (params: Params, key = 'goalEvent') => {
    const found = goalEvents.find(({ id }) => id === params[key])
    return found === undefined
      ? 'a goal event'
      : `${found.name} on ${day(found.date)}`
  }
  const name = (params: Params, key: string) =>
    goalEvents.find(({ id }) => id === params[key])?.name ?? 'a goal event'
  const away = (params: Params) => {
    const found = timeOff.find(({ id }) => id === params.interruption)
    return found === undefined
      ? 'your time off'
      : `your ${TIME_OFF_WORDS[found.type]} from ${day(found.startsOn)}`
  }

  const WORDS: Readonly<Record<string, (params: Params) => string>> = {
    'goal-event-sport-added': (p) =>
      `Your plan trains ${SPORT_WORDS[text(p, 'sport')] ?? text(p, 'sport')} too, for ${event(p)}.`,
    'strength-needs-gym': () =>
      'No strength sessions in this plan. Draft your next plan to add bodyweight strength, which needs no gym.',
    'goal-event-in-the-past': (p) =>
      `${event(p)} has passed, so your plan leaves it out.`,
    'goal-event-during-interruption': (p) =>
      `${event(p)} falls in ${away(p)}, so your plan leaves it out. Move one of them to plan it.`,
    'until-cleared': (p) =>
      `Your plan keeps to ${away(p)} until you end it in Time off.`,
    'no-sport-known': () =>
      'No recent training and no goal event, so your plan has no sport to train yet.',
    'no-goal-event': (p) =>
      `With no goal event, your plan builds your base for ${weeks(count(p, 'weeks'))}.`,
    'anchored-on-lower-priority': (p) =>
      `Your plan builds towards ${event(p)}, ${PRIORITY_WORDS[text(p, 'priority') as Priority] ?? 'a'} event, since no A event comes after it.`,
    'a-events-same-week': (p) =>
      `${name(p, 'first')} and ${name(p, 'second')} are in the same week, so your plan builds towards ${name(p, 'first')}.`,
    'a-events-compete': (p) =>
      `${name(p, 'first')} and ${name(p, 'second')} are ${count(p, 'daysApart')} days apart, so you race the second on the fitness built for the first.`,
    'recovery-cut-short': (p) =>
      count(p, 'weeks') === 0
        ? `No recovery after ${name(p, 'goalEvent')}, rather than ${weeks(count(p, 'wanted'))}, to fit what comes next.`
        : `Recovery after ${name(p, 'goalEvent')} is ${weeks(count(p, 'weeks'))} rather than ${weeks(count(p, 'wanted'))}, to fit what comes next.`,
    'taper-cut-short': (p) =>
      `The taper before ${name(p, 'goalEvent')} is ${weeks(count(p, 'weeks'))} rather than ${weeks(count(p, 'wanted'))}.`,
    'event-during-recovery': (p) =>
      `${event(p)} falls in your recovery after ${name(p, 'after')}.`,
  }

  return tradeOffs.flatMap(({ code, params }) => {
    const words = WORDS[code]
    return words === undefined ? [] : [capitalised(words(params))]
  })
}

const capitalised = (line: string) =>
  line.charAt(0).toUpperCase() + line.slice(1)
