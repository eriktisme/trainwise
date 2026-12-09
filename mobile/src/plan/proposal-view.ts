import type { PlannedTradeOff, PlannedWorkout, Sport } from '@repo/contracts'

import {
  formatDay,
  formatDayOfYear,
  formatDuration,
  formatLongDay,
} from '@/format/format'
import { sportLabel } from '@/ui/sport'

import { addDays, dateOf, dayOf } from './days'
import type { ProposalRow } from './proposals'
import type { PlanRow } from './rows'
import type { TradeOffFacts } from './trade-offs'
import { weeksOf } from './week'
import { workoutDetail, workoutTitle } from './workout'
import { reasonsOfWorkout, workoutReasonLines } from './workout-reasons'

/** One side of a change: the Workout as it is, or as it will be. */
export interface ProposalSide {
  readonly sport: Sport
  readonly title: string
  /** "Run · 40 min · Z2". */
  readonly detail: string
}

export interface ProposalChange {
  readonly key: string
  /** The day it lands on, YYYY-MM-DD. */
  readonly date: string
  /** "Thu 10 Dec". */
  readonly day: string
  /** "Thursday 10 December". */
  readonly longDay: string
  /** Undefined for a Workout the Proposal adds. */
  readonly before: ProposalSide | undefined
  /** Undefined for a Workout the Proposal removes. */
  readonly after: ProposalSide | undefined
  /** Why the Workout after is planned so, on its day and this hard and long. */
  readonly why: readonly string[]
}

/** A Week the Proposal changes: its changes, and its planned Training Load and minutes before and after. */
export interface ProposalWeek {
  /** "Week of 7 December". */
  readonly label: string
  /** In day order, including the trims that let a later Week build back gradually. */
  readonly changes: readonly ProposalChange[]
  readonly load: { readonly before: number; readonly after: number }
  readonly time: { readonly before: string; readonly after: string }
}

export interface ProposalView {
  readonly id: string
  readonly answer: ProposalRow['answer']
  /** "Proposed today", or the day it was. */
  readonly drafted: string
  /** "Proposed Wednesday 9 December". */
  readonly draftedLong: string
  /** False once the plan on the phone is not the one it was drafted against, so TrainWise would refuse it. */
  readonly approvable: boolean
  /** Why it is proposed, in its own reasons' words; empty until its drafter has words. */
  readonly why: readonly string[]
  /** The one sentence a card leads with: its first reason, or else the first changed Workout's. */
  readonly gist: string | undefined
  /** "2 changes". */
  readonly count: string
  readonly changes: readonly ProposalChange[]
  readonly weeks: readonly ProposalWeek[]
}

type Params = PlannedTradeOff['params']

/*
 * Words for the reason codes a Proposal carries, keyed by code. Each drafter,
 * such as the Missed Workout or pain, adds its own codes' words here.
 */
const WORDS: Readonly<
  Record<string, (params: Params, facts: TradeOffFacts) => string>
> = {}

/** Why a Proposal is made, one sentence a reason, in the engine's order; a code this build has no words for is left out. */
export const proposalReasonLines = (
  reasons: readonly PlannedTradeOff[],
  facts: TradeOffFacts,
  words = WORDS
): string[] =>
  reasons.flatMap(({ code, params }) => {
    const word = words[code]
    return word === undefined ? [] : [word(params, facts)]
  })

const sideOf = (
  workout: PlannedWorkout,
  goalEvents: TradeOffFacts['goalEvents']
): ProposalSide => {
  const event = goalEvents.find(({ id }) => id === workout.goalEventId)
  return {
    sport: workout.sport,
    title: workoutTitle(workout, event?.name),
    // The Sport by name, so its colour is never the only way to tell.
    detail: `${sportLabel[workout.sport]} · ${workoutDetail(workout, undefined)}`,
  }
}

const changeCount = (n: number) => (n === 1 ? '1 change' : `${n} changes`)

/**
 * What a Proposal changes, in words: each Workout before and after, why each
 * one after is planned so, and what it does to each Week it touches, against
 * the Season Plan on the phone.
 */
export const proposalView = (
  proposal: ProposalRow,
  current: PlanRow | undefined,
  facts: TradeOffFacts
): ProposalView => {
  const today = dateOf(facts.today)
  const weeks =
    current === undefined ? [] : weeksOf(current.phases, current.exerciseLists)
  const planned = weeks.flatMap((week) => week.workouts)
  const loads = new Map<string, { load: number; minutes: number }>()
  const weekOf = (date: string) =>
    weeks.find(
      (week) => week.startsOn <= date && date < addDays(week.startsOn, 7)
    )
  const move = (workout: PlannedWorkout, sign: number) => {
    const week = weekOf(workout.date)
    if (week === undefined) return
    const at = loads.get(week.startsOn) ?? { load: 0, minutes: 0 }
    loads.set(week.startsOn, {
      load: at.load + sign * (workout.trainingLoad ?? 0),
      minutes: at.minutes + sign * (workout.minutes ?? 0),
    })
  }

  // The Weeks each change moves load in: a Workout moved across Weeks touches both.
  const touches = new Map<string, readonly (string | undefined)[]>()
  const changes = proposal.changes.flatMap((change, at): ProposalChange[] => {
    const before =
      change.before === null
        ? undefined
        : planned.find(({ id }) => id === change.before)
    // One this plan no longer holds says nothing true, so it is left out.
    if (change.before !== null && before === undefined) return []
    if (before !== undefined) move(before, -1)
    if (change.after !== null) move(change.after, 1)
    const date = change.after?.date ?? before?.date ?? facts.today
    touches.set(`${date}-${at}`, [
      before === undefined ? undefined : weekOf(before.date)?.startsOn,
      change.after === null ? undefined : weekOf(change.after.date)?.startsOn,
    ])
    const lines =
      change.after === null
        ? undefined
        : workoutReasonLines(
            reasonsOfWorkout(change.after, proposal.workoutReasons ?? []),
            facts,
            change.after.sport
          )
    return [
      {
        key: `${date}-${at}`,
        date,
        day: formatDay(dateOf(date), today),
        longDay: formatLongDay(dateOf(date), today),
        before:
          before === undefined ? undefined : sideOf(before, facts.goalEvents),
        after:
          change.after === null
            ? undefined
            : sideOf(change.after, facts.goalEvents),
        why: lines === undefined ? [] : [...lines.day, ...lines.effort],
      },
    ]
  })
  // Stable, so changes on one day keep the drafter's order.
  changes.sort((a, b) => a.date.localeCompare(b.date))

  const why = proposalReasonLines(proposal.reasons, facts)
  const drafted = dayOf(proposal.draftedAt)
  return {
    id: proposal.id,
    answer: proposal.answer,
    drafted:
      drafted === facts.today
        ? 'Proposed today'
        : `Proposed ${formatDayOfYear(proposal.draftedAt, today)}`,
    draftedLong: `Proposed ${formatLongDay(proposal.draftedAt, today)}`,
    approvable: current?.id === proposal.seasonPlanId,
    why,
    gist: why[0] ?? changes.find(({ why: lines }) => lines.length > 0)?.why[0],
    count: changeCount(changes.length),
    changes,
    weeks: weeks.flatMap((week) => {
      const moved = loads.get(week.startsOn)
      if (moved === undefined) return []
      return [
        {
          label: `Week of ${formatDayOfYear(dateOf(week.startsOn), today)}`,
          changes: changes.filter(({ key }) =>
            touches.get(key)?.includes(week.startsOn)
          ),
          load: {
            before: Math.round(week.trainingLoad),
            after: Math.round(week.trainingLoad + moved.load),
          },
          time: {
            before: formatDuration(week.minutes * 60),
            after: formatDuration((week.minutes + moved.minutes) * 60),
          },
        },
      ]
    }),
  }
}
