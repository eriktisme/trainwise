import { v5 as uuidv5 } from 'uuid'

import {
  type Day,
  type Forecast,
  type InsightInput,
  type InsightKind,
  type InsightReason,
  isWin,
  type Noticed,
  type ResultRange,
  type Weekday,
} from '@/domain/engine'

/**
 * What an Insight suggests the Athlete look at, by what it is and its ID: a
 * Proposal, or a Threshold Proposal. A Scenario (#227) joins as a kind of
 * its own, so a stored link never has to change shape.
 */
export interface Suggestion {
  readonly kind: 'proposal' | 'threshold-proposal'
  readonly id: string
}

/** Something TrainWise noticed that the Athlete should know, as `GLOSSARY.md` names it, kept from the day it was raised until it passed. */
export interface Insight {
  readonly id: string
  readonly kind: InsightKind
  /** What it is about, such as a weekday or a Goal Event, so the same thing is kept as one Insight. */
  readonly subject: string
  /** The reason code and numbers as first noticed, which the app words. */
  readonly reason: InsightReason
  readonly suggests: Suggestion | null
  readonly raisedOn: Day
  /** The day it was no longer noticed; null while it holds. */
  readonly passedOn: Day | null
}

/*
 * One noticed again within a week of passing is the same thing coming back,
 * such as a run of low mornings broken by one ready morning, so it is
 * reopened rather than told again.
 */
export const GRACE_DAYS = 7

export type InsightChange =
  | { readonly change: 'raise'; readonly insight: Insight }
  | {
      readonly change: 'reopen' | 'suggest'
      readonly id: string
      readonly suggests: Suggestion | null
    }
  | { readonly change: 'pass'; readonly id: string; readonly on: Day }

const DAY_MS = 86_400_000

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

const NAMESPACE = 'c1e5a3f2-4b7d-4e8a-9a61-2f3d5b7c9e14'

/** Its ID, from the Athlete, what it is about and the day it was raised, so two Updates raising it at once keep one. */
export const insightIdOf = (
  athleteId: string,
  kind: InsightKind,
  subject: string,
  raisedOn: Day
): string =>
  uuidv5(
    `trainwise:${athleteId}:insight:${kind}:${subject}:${raisedOn}`,
    NAMESPACE
  )

const same = (a: { kind: string; subject: string }, b: typeof a) =>
  a.kind === b.kind && a.subject === b.subject

/**
 * What to change in the Athlete's kept Insights, given what is noticed
 * today: raise what is new, reopen what came back within GRACE_DAYS, pass
 * what is no longer noticed, and point an open one at a newer suggestion.
 * `kept` holds the open Insights and those passed in the last GRACE_DAYS,
 * and `waiting` the IDs of what waits for the Athlete now.
 */
export const insightChanges = (
  today: Day,
  noticed: readonly (Noticed & { readonly suggests: Suggestion | null })[],
  kept: readonly Insight[],
  waiting: ReadonlySet<string>,
  idOf: (kind: InsightKind, subject: string, raisedOn: Day) => string
): InsightChange[] => {
  const changes: InsightChange[] = []
  const since = addDays(today, -GRACE_DAYS)
  // A kept suggestion stays while it waits, so one the Coach prepares (#233) is not undone, and goes once answered.
  const suggested = (now: Suggestion | null, before: Suggestion | null) =>
    now ?? (before !== null && waiting.has(before.id) ? before : null)
  for (const each of noticed) {
    const open = kept.find((k) => k.passedOn === null && same(k, each))
    if (open !== undefined) {
      const suggests = suggested(each.suggests, open.suggests)
      if (suggests?.id !== open.suggests?.id)
        changes.push({ change: 'suggest', id: open.id, suggests })
      continue
    }
    const passed = kept
      .filter(
        (k) => k.passedOn !== null && k.passedOn >= since && same(k, each)
      )
      .toSorted((a, b) => ((a.passedOn ?? '') < (b.passedOn ?? '') ? 1 : -1))[0]
    if (passed !== undefined) {
      changes.push({
        change: 'reopen',
        id: passed.id,
        suggests: suggested(each.suggests, passed.suggests),
      })
      continue
    }
    changes.push({
      change: 'raise',
      insight: {
        id: idOf(each.kind, each.subject, today),
        kind: each.kind,
        subject: each.subject,
        reason: each.reason,
        suggests: each.suggests,
        raisedOn: today,
        passedOn: null,
      },
    })
  }
  for (const open of kept)
    if (open.passedOn === null && !noticed.some((each) => same(open, each)))
      changes.push({ change: 'pass', id: open.id, on: today })
  return changes
}

/** What waits for the Athlete that an Insight can point at. */
export interface Waiting {
  readonly proposals: readonly {
    readonly id: string
    readonly reasons: readonly {
      readonly code: string
      readonly params: Readonly<Record<string, string | number>>
    }[]
  }[]
  readonly thresholdProposals: readonly {
    readonly id: string
    readonly sport: string
    readonly measure: string
  }[]
}

const WEEKDAY_OF: readonly Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

const weekdayOf = (day: string): Weekday | undefined =>
  WEEKDAY_OF[new Date(`${day}T00:00:00Z`).getUTCDay()]

/**
 * The change waiting that answers what was noticed: the Threshold Proposal
 * of a moved Threshold, the Missed Workouts' Proposal answering one on the
 * weekday of a pattern, the easier day offered after low mornings, or the
 * recovery offered after a race, the more Availability offered after
 * Weeks well over plan, or the Threshold Test offered for a stale
 * Threshold. A Fatigue or Forecast Insight has none until the Coach (#233)
 * or a Scenario (#227) prepares one.
 */
export const suggestionFor = (
  noticed: Noticed,
  waiting: Waiting
): Suggestion | null => {
  const proposal = (found: { readonly id: string } | undefined) =>
    found === undefined ? null : { kind: 'proposal' as const, id: found.id }
  switch (noticed.kind) {
    case 'threshold-moved': {
      const found = waiting.thresholdProposals.find(
        ({ sport, measure }) => `${sport}:${measure}` === noticed.subject
      )
      return found === undefined
        ? null
        : { kind: 'threshold-proposal', id: found.id }
    }
    case 'missed-workouts-pattern':
      return proposal(
        waiting.proposals.find(({ reasons }) =>
          reasons.some(
            ({ code, params }) =>
              code === 'missed-workout' &&
              weekdayOf(String(params.date)) === noticed.subject
          )
        )
      )
    case 'low-readiness-mornings':
      return proposal(
        waiting.proposals.find(({ reasons }) =>
          reasons.some(({ code }) => code === 'readiness')
        )
      )
    case 'race-recap':
      return proposal(
        waiting.proposals.find(({ reasons }) =>
          reasons.some(
            ({ code, params }) =>
              code === 'race-recovery' && params.goalEvent === noticed.subject
          )
        )
      )
    case 'threshold-test':
      return proposal(
        waiting.proposals.find(({ reasons }) =>
          reasons.some(
            ({ code, params }) =>
              code === 'threshold-test' && params.sport === noticed.subject
          )
        )
      )
    case 'more-availability':
      return proposal(
        waiting.proposals.find(({ reasons }) =>
          reasons.some(
            ({ code, params }) =>
              code === 'more-availability' && params.weekOf === noticed.subject
          )
        )
      )
    default:
      return null
  }
}

/** The offers of more Availability waiting, as the engine reads them from each Proposal's reason. */
export const moreAvailabilityOffered = (
  waiting: Waiting['proposals']
): InsightInput['moreAvailability'] =>
  waiting.flatMap(({ reasons }) =>
    reasons.flatMap(({ code, params }) =>
      code === 'more-availability'
        ? [
            {
              weekOf: String(params.weekOf),
              from: Number(params.from),
              to: Number(params.to),
              share: Number(params.share),
            },
          ]
        : []
    )
  )

/** The Threshold Tests waiting, as the engine reads them from each Proposal's reason. */
export const thresholdTestsOffered = (
  waiting: Waiting['proposals']
): InsightInput['thresholdTests'] =>
  waiting.flatMap(({ reasons }) =>
    reasons.flatMap(({ code, params }) =>
      code === 'threshold-test' &&
      (params.sport === 'running' || params.sport === 'cycling') &&
      (params.measure === 'pace' || params.measure === 'power')
        ? [
            {
              sport: params.sport,
              measure: params.measure,
              days: params.days === undefined ? null : Number(params.days),
              on: String(params.on),
            },
          ]
        : []
    )
  )

/** The engine's view of each Goal Event's Forecast, from the latest one stored and its weekly history. */
export const forecastsForInsights = (
  stored: readonly {
    readonly goalEventId: string
    readonly forecast: Forecast
    readonly history: readonly {
      readonly weekOf: Day
      readonly onTheDay: ResultRange | null
      readonly today: ResultRange | null
    }[]
  }[]
): InsightInput['forecasts'] =>
  stored.map(({ goalEventId, forecast, history }) => ({
    goalEventId,
    targets: forecast.kind === 'range' ? forecast.targets : [],
    onTheDay: forecast.kind === 'range' ? forecast.onTheDay : null,
    today: forecast.kind === 'range' ? forecast.today : null,
    history: history.map(({ weekOf, onTheDay, today }) => ({
      weekOf,
      onTheDay,
      today,
    })),
  }))

// The Wins worth interrupting the Athlete for; a smaller one waits for the Weekly Review.
const BIG_WINS: ReadonlySet<InsightKind> = new Set<InsightKind>([
  'threshold-up',
  'forecast-reached-target',
  'phase-completed',
])

/** Whether an Insight is a Win, and whether the phone notifies of it: every one but a smaller Win does. */
export const toneOf = (
  kind: InsightKind
): { readonly win: boolean; readonly notifies: boolean } => ({
  win: isWin(kind),
  notifies: !isWin(kind) || BIG_WINS.has(kind),
})
