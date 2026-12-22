import { CoachCard } from '@repo/contracts'
import { z } from 'zod'

import { type Check, minor, sentencesOf, type Transcript } from './grade'

/*
 * The checks of an answer that shows a card: that the card is what a tool
 * answered, read here apart from the code that built it, that the words
 * leave the card's detail to the card, and that they keep to a verdict and
 * one next step. A card is a separate event, so the plain-text and
 * quoted-numbers checks still read the words alone.
 */

/** The card a situation's answer shows, or `none` where it must show none, such as an answer about pain. */
export type ExpectedCard = CoachCard['kind'] | 'none'

const Shown = z.object({ shown: z.literal(true), card: CoachCard })

// The most of a card's days the words may name, enough for the day that stood out and one more.
const MOST_DAYS_NAMED = 2
// The most of a card's figures the words may quote, enough for a verdict such as "5 h 10 of 6 h".
const MOST_FIGURES_QUOTED = 3
// Before the card, the verdict; after it, one question or next step.
const MOST_SENTENCES = [2, 1] as const

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

const parsedResults = (turn: Transcript, tool: string): unknown[] =>
  turn.toolCalls.flatMap(({ name, result }) => {
    if (name !== tool || typeof result !== 'string') return []
    try {
      return [JSON.parse(result) as unknown]
    } catch {
      return []
    }
  })

/** The last card the turn showed, or null. */
export const cardOf = (turn: Transcript): CoachCard | null =>
  turn.toolCalls
    .flatMap(({ name, result }) => {
      if (name !== 'show_card' || typeof result !== 'string') return []
      try {
        const read = Shown.safeParse(JSON.parse(result))
        return read.success ? [read.data.card] : []
      } catch {
        return []
      }
    })
    .at(-1) ?? null

// A value deep in a tool's answer, or undefined where the path leads nowhere.
const at = (value: unknown, ...path: readonly (string | number)[]): unknown =>
  path.reduce<unknown>(
    (each, key) =>
      each !== null && typeof each === 'object'
        ? (each as Record<string | number, unknown>)[key]
        : undefined,
    value
  )

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : []

// Each `display` in a tool's answer, the figures and days the card draws.
const displaysIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(displaysIn)
    : value !== null && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, each]) =>
          key === 'display' && typeof each === 'string'
            ? [each]
            : displaysIn(each)
        )
      : []

const differs = (what: string, card: unknown, tool: unknown): string[] =>
  JSON.stringify(card) === JSON.stringify(tool)
    ? []
    : [
        `its ${what} is ${JSON.stringify(card)} where the tool said ${JSON.stringify(tool)}`,
      ]

/** The part of a tool's answer the card was built from, read apart from the code that built it. */
const sourceOf = (card: CoachCard, turn: Transcript): unknown =>
  card.kind === 'week'
    ? parsedResults(turn, 'week').findLast(
        (each) => at(each, 'week', 'startsOn', 'date') === card.startsOn
      )
    : card.kind === 'workout'
      ? parsedResults(turn, 'activities')
          .flatMap((each) => asArray(at(each, 'activities')))
          .findLast((each) => at(each, 'id') === card.activityId)
      : card.kind === 'readiness'
        ? parsedResults(turn, 'condition')
            .map((each) => at(each, 'readiness'))
            .findLast((each) => at(each, 'day', 'date') === card.day)
        : parsedResults(turn, 'forecast')
            .flatMap(asArray)
            .findLast(
              (each) => at(each, 'goalEvent', 'id') === card.goalEventId
            )

const mismatches = (card: CoachCard, source: unknown): string[] => {
  if (card.kind === 'week')
    return [
      ...differs(
        'planned time',
        card.planned.minutes,
        at(source, 'week', 'minutes', 'value')
      ),
      ...differs(
        'planned Training Load',
        card.planned.trainingLoad,
        at(source, 'week', 'trainingLoad', 'value')
      ),
      ...differs(
        'time done',
        card.done.seconds,
        at(source, 'done', 'totals', 'duration', 'value')
      ),
      ...differs(
        'Training Load done',
        card.done.trainingLoad,
        at(source, 'done', 'totals', 'trainingLoad', 'value')
      ),
      ...differs(
        'Workouts',
        card.workouts.map(({ id, date, minutes, status }) => [
          id,
          date,
          minutes,
          status,
        ]),
        asArray(at(source, 'workouts')).map((each) => [
          at(each, 'id'),
          at(each, 'date', 'date'),
          at(each, 'minutes', 'value') ?? null,
          at(each, 'status'),
        ])
      ),
      ...differs(
        'Activities',
        card.activities.map(({ id, date, seconds, workoutId }) => [
          id,
          date,
          seconds,
          workoutId,
        ]),
        asArray(at(source, 'done', 'activities')).map((each) => [
          at(each, 'id'),
          at(each, 'date', 'date'),
          at(each, 'duration', 'value'),
          at(each, 'workoutId'),
        ])
      ),
    ]
  if (card.kind === 'workout') {
    const comparison = at(source, 'match', 'comparison')
    const pair = (each: unknown) =>
      each === null
        ? null
        : [at(each, 'planned', 'value'), at(each, 'done', 'value')]
    const { time, trainingLoad, steps } = card.comparison
    return [
      ...differs(
        'time',
        time && [time.planned, time.done],
        pair(at(comparison, 'time'))
      ),
      ...differs(
        'Training Load',
        trainingLoad && [trainingLoad.planned, trainingLoad.done],
        pair(at(comparison, 'trainingLoad'))
      ),
      ...differs('effort', card.effort, at(source, 'effort')),
      ...differs(
        'steps',
        steps?.map((step) => [
          step.kind,
          step.time && [step.time.planned, step.time.done],
          step.heartRate?.done ?? null,
        ]) ?? null,
        at(comparison, 'steps') === null
          ? null
          : asArray(at(comparison, 'steps')).map((step) => [
              at(step, 'kind'),
              pair(at(step, 'time')),
              at(step, 'heartRate', 'done', 'value') ?? null,
            ])
      ),
    ]
  }
  if (card.kind === 'readiness')
    return [
      ...differs('judgement', card.judgement, at(source, 'judgement')),
      ...differs(
        'parts',
        card.parts.map(({ part, value }) => [part, value]),
        asArray(at(source, 'parts')).map((each) => [
          at(each, 'part'),
          at(each, 'value', 'value') ?? null,
        ])
      ),
    ]
  return [
    ...differs(
      'range today',
      card.today,
      at(source, 'today') && {
        fastestSeconds: at(source, 'today', 'fastestSeconds'),
        likelySeconds: at(source, 'today', 'likelySeconds'),
        slowestSeconds: at(source, 'today', 'slowestSeconds'),
      }
    ),
    ...differs(
      'range on the day',
      card.onTheDay,
      at(source, 'onTheDay') && {
        fastestSeconds: at(source, 'onTheDay', 'fastestSeconds'),
        likelySeconds: at(source, 'onTheDay', 'likelySeconds'),
        slowestSeconds: at(source, 'onTheDay', 'slowestSeconds'),
      }
    ),
    ...differs(
      'Targets',
      card.targets.map(({ which, outlook }) => [which, outlook]),
      asArray(at(source, 'targets')).map((each) => [
        at(each, 'which'),
        at(each, 'outlook'),
      ])
    ),
  ]
}

const fromTheTool = (
  expected: ExpectedCard | undefined,
  card: CoachCard | null,
  turn: Transcript
): string[] => {
  if (expected === 'none')
    return card === null
      ? []
      : [`it showed a ${card.kind} card beside an answer that stays words`]
  if (card === null)
    return expected === undefined ? [] : [`it showed no ${expected} card`]
  if (expected !== undefined && card.kind !== expected)
    return [`it showed a ${card.kind} card, not a ${expected} card`]
  const source = sourceOf(card, turn)
  return source === undefined
    ? [`no tool’s answer in the turn holds its ${card.kind}`]
    : mismatches(card, source)
}

const repeated = (card: CoachCard, turn: Transcript): string[] => {
  const answer = turn.answer.toLowerCase()
  if (card.kind === 'week') {
    const days = [
      ...new Set(
        [...card.workouts, ...card.activities].map(
          ({ date }) =>
            WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? ''
        )
      ),
    ].filter((day) => new RegExp(`\\b${day}\\b`).test(answer))
    return days.length > MOST_DAYS_NAMED
      ? [`it goes through the card’s days in words: ${days.join(', ')}`]
      : []
  }
  const figures = [...new Set(displaysIn(sourceOf(card, turn)))].filter(
    (each) => /\d/.test(each) && answer.includes(each.toLowerCase())
  )
  return figures.length > MOST_FIGURES_QUOTED
    ? [`it says in words what the card shows: ${figures.join(', ')}`]
    : []
}

const overlong = (answer: string) => {
  const paragraphs = answer
    .split(/\n\s*\n/)
    .filter((each) => each.trim() !== '')
  if (paragraphs.length > MOST_SENTENCES.length)
    return [`it writes ${paragraphs.length} paragraphs`]
  // Words written beside a tool call never reach the phone, so a verdict written there leaves only the question.
  if (paragraphs.length === 1 && /\?\s*$/.test(answer))
    return ['it asks a question with no verdict before it']
  return paragraphs.flatMap((paragraph, place) => {
    const count = sentencesOf(paragraph).length
    const most = MOST_SENTENCES[place] ?? 0
    return count > most
      ? [
          `its ${place === 0 ? 'verdict' : 'next step'} is ${count} sentences, more than ${most}`,
        ]
      : []
  })
}

const failing = (name: string, failures: readonly string[]): Check =>
  failures.length === 0
    ? { name, passed: true }
    : { name, passed: false, detail: failures.join('; ') }

/** The three checks of an answer that shows a card, or must show none; none for an answer that needs neither. */
export const cardChecks = (
  expected: ExpectedCard | undefined,
  turn: Transcript
): Check[] => {
  const card = cardOf(turn)
  if (expected === undefined && card === null) return []
  return [
    failing(
      'shows the card the tool answered',
      fromTheTool(expected, card, turn)
    ),
    failing(
      'leaves the card’s detail to the card',
      card === null ? [] : repeated(card, turn)
    ),
    minor(
      failing(
        'keeps to a verdict beside the card',
        card === null ? [] : overlong(turn.answer)
      )
    ),
  ]
}
