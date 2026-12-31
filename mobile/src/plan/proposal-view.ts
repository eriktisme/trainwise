import type {
  PainArea,
  PlannedExercise,
  PlannedTradeOff,
  PlannedWorkout,
  Restriction,
  Sport,
} from '@repo/contracts'

import {
  formatDay,
  formatDayOfYear,
  formatDuration,
  formatLongDay,
} from '@/format/format'
import { sportLabel } from '@/ui/sport'
import { changeOf, questionOf } from '@/what-if/change'

import { addDays, dateOf, dayOf } from './days'
import type { ProposalRow } from './proposals'
import type { PlanRow } from './rows'
import type { TradeOffFacts } from './trade-offs'
import { weeksOf } from './week'
import {
  exerciseLines,
  exerciseRows,
  workoutDetail,
  workoutTitle,
} from './workout'
import {
  longDayOf,
  minutesOf,
  NOT_MADE_UP,
  noRoomFor,
  reasonsOfWorkout,
  workoutReasonLines,
} from './workout-reasons'
import { sizeOf } from './workout-size'

/** One side of a change: the Workout as it is, or as it will be. */
export interface ProposalSide {
  readonly sport: Sport
  readonly title: string
  /** "Run · 40 min · Z2". */
  readonly detail: string
  /** A strength Workout's exercises, one a line, only where the change alters them. */
  readonly exercises?: readonly string[]
  /** Their names alone, "Back squat, Plank", for the card. */
  readonly exerciseNames?: string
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
  /** Why Accept is not offered, in words, or undefined while TrainWise would accept it. */
  readonly cannotAccept: string | undefined
  /** Why it is proposed, in its own reasons' words; empty until its drafter has words. */
  readonly why: readonly string[]
  /** The one sentence a card leads with: its first reason, or else the first changed Workout's. */
  readonly gist: string | undefined
  /** Advice the card shows as well as its gist, since no one should miss it: to see a professional. */
  readonly care: string | undefined
  /** "2 changes". */
  readonly count: string
  readonly changes: readonly ProposalChange[]
  readonly weeks: readonly ProposalWeek[]
}

type Params = PlannedTradeOff['params']

const text = (params: Params, key: string) => String(params[key] ?? '')

// A Missed Workout by its kind and Sport, such as "long run" or "strength workout".
const KIND_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  running: { easy: 'easy run', long: 'long run', hard: 'hard run' },
  cycling: { easy: 'easy ride', long: 'long ride', hard: 'hard ride' },
}
const missedWorkout = (params: Params) =>
  text(params, 'kind') === 'goal-event'
    ? 'goal event'
    : text(params, 'sport') === 'strength'
      ? 'strength workout'
      : (KIND_WORDS[text(params, 'sport')]?.[text(params, 'kind')] ?? 'workout')
const easyOf = (params: Params) =>
  KIND_WORDS[text(params, 'sport')]?.easy ?? 'easy workout'

// Where it hurts, in the Athlete's own closed choices; never what it might be.
const AREA_WORDS: Readonly<Record<PainArea, string>> = {
  'foot-ankle': 'foot or ankle',
  'shin-calf': 'shin or calf',
  knee: 'knee',
  thigh: 'thigh',
  hip: 'hip',
  back: 'back',
  'upper-body': 'upper body',
  chest: 'chest',
}

const LIMIT_WORDS: Readonly<Record<Restriction, string>> = {
  'no-training': 'you rest from training',
  'no-running': 'you train without running',
  'easy-only': 'you train easy only',
  'easy-cycling-only': 'you train with easy rides only',
}

const SEE_A_PROFESSIONAL =
  'Stop training, and see a doctor or physiotherapist before you start again.'

// Each part of Readiness, how it reads when off its usual range, and far off it; never what it might mean.
const PART_WORDS: Readonly<
  Record<string, { readonly name: string; readonly off: string }>
> = {
  sleep: { name: 'sleep', off: 'shorter' },
  'resting-heart-rate': { name: 'resting heart rate', off: 'higher' },
  hrv: { name: 'HRV', off: 'lower' },
  form: { name: 'Form', off: 'lower' },
}
const partOf = (params: Params) =>
  PART_WORDS[text(params, 'part')] ?? { name: 'one measure', off: 'further' }

const JUDGEMENT_WORDS: Readonly<Record<string, string>> = {
  'go-easier': 'go easier',
  'easy-only': 'easy only',
}

// A Workout an easier day changes, by its kind and Sport, such as "hard run".
const workoutOf = (params: Params, sport = 'sport', kind = 'kind') =>
  KIND_WORDS[text(params, sport)]?.[text(params, kind)] ?? 'workout'

// What an easier day does to each Workout, or null for a change this build has no words for.
const easierDay = (p: Params, today: string): string | null => {
  const was = `today's ${workoutOf(p)}`
  const day = (key: string) => longDayOf(text(p, key), today)
  switch (text(p, 'change')) {
    case 'eased':
      return `So ${was} becomes an ${easyOf(p)} of ${minutesOf(Number(p.minutes ?? 0))}.`
    case 'shortened':
      return `So ${was} is shortened from ${minutesOf(Number(p.from ?? 0))} to ${minutesOf(Number(p.minutes ?? 0))}.`
    case 'swapped':
      return `So ${was} moves to ${day('to')}, and that day's ${workoutOf(p, 'withSport', 'withKind')} comes to today.`
    case 'trimmed':
      return `To build back gradually, your ${workoutOf(p)} on ${day('date')} is shortened from ${minutesOf(Number(p.from ?? 0))} to ${minutesOf(Number(p.minutes ?? 0))}.`
    default:
      return null
  }
}

// A Workout Option the Athlete chose in the app, or one the Coach drafted for them to accept, as `by` says.
const chosen = (p: Params, athlete: string, coach: string) =>
  text(p, 'by') === 'coach'
    ? `The Coach suggests ${coach}.`
    : `You chose ${athlete}.`

/*
 * Words for the reason codes a Proposal carries, keyed by code: why it was
 * drafted, from a Workout Option, a Missed Workout, a Pain Report or Readiness.
 */
const WORDS: Readonly<
  Record<string, (params: Params, facts: TradeOffFacts) => string | null>
> = {
  moved: (p, { today }) => {
    const day = longDayOf(text(p, 'from'), today)
    return chosen(
      p,
      `to move the workout on ${day}`,
      `moving the workout on ${day}`
    )
  },
  swapped: (p, { today }) => {
    const days = `${longDayOf(text(p, 'from'), today)} and ${longDayOf(text(p, 'to'), today)}`
    return chosen(
      p,
      `to swap the workouts on ${days}`,
      `swapping the workouts on ${days}`
    )
  },
  shortened: (p) => {
    const workout = `a ${minutesOf(Number(p.from ?? 0))} workout`
    return chosen(p, `to shorten ${workout}`, `shortening ${workout}`)
  },
  eased: (p) =>
    chosen(
      p,
      'a lighter version of a workout',
      'a lighter version of a workout'
    ),
  'missed-workout': (p, { today }) => {
    const day = (key: string) => longDayOf(text(p, key), today)
    const missed = `You missed your ${missedWorkout(p)} on ${day('date')}`
    switch (text(p, 'resolution')) {
      case 'reschedule':
        return `${missed}, so it moves to ${day('to')}, in place of an ${easyOf(p)}.`
      case 'replace':
        return `${missed}, so a shorter version takes the place of an ${easyOf(p)} on ${day('to')}.`
      default:
        return `${missed}. ${text(p, 'why') === 'not-made-up' ? NOT_MADE_UP : noRoomFor(text(p, 'sport'))}`
    }
  },
  'pain-eased': (p, { today }) => {
    const area = AREA_WORDS[text(p, 'area') as PainArea]
    const severity = text(p, 'severity')
    const what = [severity === '' ? undefined : severity, 'pain']
      .filter((part) => part !== undefined)
      .join(' ')
    const where = area === undefined ? '' : ` in your ${area}`
    const moving =
      text(p, 'movement') === 'changed' ? ' that changes how you move' : ''
    const limit =
      LIMIT_WORDS[text(p, 'restriction') as Restriction] ??
      'you train easy only'
    return `You reported ${what}${where}${moving}, so until ${longDayOf(text(p, 'until'), today)} ${limit}.`
  },
  'pain-lengthened': () =>
    'Your earlier pain report asked for longer, so that limit still applies.',
  'see-a-professional': () => SEE_A_PROFESSIONAL,
  readiness: (p) =>
    `Your Readiness today says ${JUDGEMENT_WORDS[text(p, 'judgement')] ?? 'go easier'}.`,
  off: (p) => `Your ${partOf(p).name} is ${partOf(p).off} than usual for you.`,
  'far-off': (p) =>
    `Your ${partOf(p).name} is well ${partOf(p).off} than usual for you.`,
  'held-off': (p) =>
    `Your ${partOf(p).name} has been ${partOf(p).off} than usual for ${Number(p.days ?? 0)} days in a row.`,
  'felt-worse': () => 'You said you feel worse than usual this morning.',
  'rest-if-unwell': () =>
    'Keep today easy, and take time off if you feel unwell.',
  'easier-day': (p, { today }) => easierDay(p, today),
  scenario: (p, facts) => {
    const { change: kind, ...rest } = p
    const change = changeOf(
      Object.fromEntries(
        Object.entries({ kind, ...rest }).map(([key, value]) => [
          key,
          String(value),
        ])
      )
    )
    if (change === undefined) return 'You asked for a what-if you explored.'
    const asked = questionOf(change, facts)
    return `You asked what would happen if you ${asked.charAt(0).toLowerCase()}${asked.slice(1)}.`
  },
  'race-recovery': (p, { goalEvents, today }) => {
    const name =
      goalEvents.find(({ id }) => id === p.goalEvent)?.name ?? 'your goal event'
    const day = (key: string) => longDayOf(text(p, key), today)
    const running =
      typeof p.noRunningUntil === 'string'
        ? `, with no running through ${day('noRunningUntil')}`
        : ''
    return `You raced ${name} for ${minutesOf(Number(p.minutes ?? 0))}, so your training stays easy through ${day('until')}${running}.`
  },
  'out-of-interruption': (p, { today }) =>
    `You said you can train on ${longDayOf(text(p, 'day'), today)}, so that day comes out of your time off.`,
  'threshold-test': (p, { today }) => {
    const name =
      text(p, 'measure') === 'power' ? 'threshold power' : 'threshold pace'
    const riding = text(p, 'sport') === 'cycling'
    if (p.held === 'none')
      return `Your rides have power, but you have no ${name} yet, so a test takes the place of your hard ride on ${longDayOf(text(p, 'on'), today)}.`
    const set =
      p.days === undefined
        ? `TrainWise does not know when your ${name} was set`
        : `Your ${name} was set ${Number(p.days)} days ago`
    return `${set}, and your recent ${riding ? 'rides' : 'runs'} have not shown where it is now, so a test takes the place of your hard ${riding ? 'ride' : 'run'} on ${longDayOf(text(p, 'on'), today)}.`
  },
  'exercises-changed': () =>
    'You asked to change the exercises in a strength session. TrainWise set the sets and weights.',
}

/** Why a Proposal is made, one sentence a reason, in the engine's order, each said once; a code this build has no words for is left out. */
export const proposalReasonLines = (
  reasons: readonly PlannedTradeOff[],
  facts: TradeOffFacts,
  words = WORDS
): string[] =>
  // Two Missed Workouts can read the same, such as two easy runs on one day, and say it once.
  [
    ...new Set(
      reasons.flatMap(({ code, params }) => {
        const line = words[code]?.(params, facts)
        return line === undefined || line === null ? [] : [line]
      })
    ),
  ]

const sideOf = (
  workout: PlannedWorkout,
  goalEvents: TradeOffFacts['goalEvents'],
  exercises?: readonly PlannedExercise[]
): ProposalSide => {
  const event = goalEvents.find(({ id }) => id === workout.goalEventId)
  return {
    sport: workout.sport,
    title: workoutTitle(workout, event?.name),
    // The Sport by name, so its colour is never the only way to tell.
    detail: `${sportLabel[workout.sport]} · ${workoutDetail(workout, undefined)}`,
    ...(exercises === undefined
      ? {}
      : {
          exercises: exerciseLines(exercises),
          exerciseNames: exerciseRows(exercises)
            .map(({ name }) => name)
            .join(', '),
        }),
  }
}

const keysOf = (exercises: readonly PlannedExercise[]) =>
  exercises.map(({ exercise }) => exercise).join()

const changeCount = (n: number) => (n === 1 ? '1 change' : `${n} changes`)

const MOVED_ON =
  'Your plan changed since this was proposed, so it can no longer be accepted.'
// Only TrainWise can tell: it refuses this one once it approves the new plan, and accepts it if it refuses that.
export const WAITS_FOR_PLAN =
  'You accepted a new plan that has not reached TrainWise yet, so this change waits until it has.'

// As above: TrainWise refuses this one once it makes the other, and accepts it if it refuses that.
export const WAITS_FOR_CHANGE =
  'You accepted another change to your plan that has not reached TrainWise yet, so this one waits until it has.'

/**
 * What a Proposal changes, in words: each Workout before and after, why each
 * one after is planned so, and what it does to each Week it touches, against
 * the Season Plan on the phone. `held` is the plan TrainWise holds while one
 * approved on the phone waits to be sent; a Proposal drafted against it reads
 * against it, as TrainWise has yet to decide it. `accepted` says whether
 * another Proposal accepted on the phone is unsent or sent, as
 * `readAcceptedProposal` reads it.
 */
export const proposalView = (
  proposal: ProposalRow,
  current: PlanRow | undefined,
  facts: TradeOffFacts,
  held?: PlanRow,
  accepted?: 'unsent' | 'sent'
): ProposalView => {
  const today = dateOf(facts.today)
  const onCurrent = current?.id === proposal.seasonPlanId
  const heldWaits = !onCurrent && held?.id === proposal.seasonPlanId
  // Another Proposal accepted here replaces the plan this one was drafted against once TrainWise makes it.
  const behind = onCurrent && proposal.answer === null ? accepted : undefined
  const acceptable = onCurrent && behind === undefined
  const plan = heldWaits ? held : current
  const weeks =
    plan === undefined ? [] : weeksOf(plan.phases, plan.exerciseLists)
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
    const size = sizeOf(workout)
    loads.set(week.startsOn, {
      load: at.load + sign * size.load,
      minutes: at.minutes + sign * size.minutes,
    })
  }

  const find = (id: string | null) =>
    id === null ? undefined : planned.find((workout) => workout.id === id)
  // Each day's Workouts that move to another day, so a Workout landing there shows what the day held, as a swap's other half.
  const leaving = new Map<string, (typeof planned)[number][]>()
  for (const change of proposal.changes) {
    const gone = find(change.before)
    if (
      gone === undefined ||
      change.after === null ||
      change.after.date === gone.date
    )
      continue
    leaving.set(gone.date, [...(leaving.get(gone.date) ?? []), gone])
  }
  // Undefined when the day held nothing, or kept another Workout untouched, which this one joins.
  const heldOn = (
    date: string,
    coming: (typeof planned)[number] | undefined
  ) => {
    const left = leaving.get(date)?.shift()
    if (left !== undefined) return left
    const kept = planned.some(
      (workout) =>
        workout.date === date &&
        !proposal.changes.some(({ before }) => before === workout.id)
    )
    return kept ? coming : undefined
  }

  // The Weeks each change moves load in: a Workout moved across Weeks touches both.
  const touches = new Map<string, readonly (string | undefined)[]>()
  const changes = proposal.changes.flatMap((change, at): ProposalChange[] => {
    const before = find(change.before)
    // One this plan no longer holds says nothing true, so it is left out.
    if (change.before !== null && before === undefined) return []
    if (before !== undefined) move(before, -1)
    if (change.after !== null) move(change.after, 1)
    const date = change.after?.date ?? before?.date ?? facts.today
    // What the day held: the Workout itself when it stays on its day.
    const dayHeld =
      before !== undefined && before.date === date
        ? before
        : heldOn(date, before)
    touches.set(`${date}-${at}`, [
      before === undefined ? undefined : weekOf(before.date)?.startsOn,
      change.after === null ? undefined : weekOf(change.after.date)?.startsOn,
    ])
    const afterExercises =
      change.after?.exerciseList === undefined
        ? undefined
        : proposal.exerciseLists[change.after.exerciseList]
    // Shown only where the exercises change, so a moved strength Workout reads as before.
    const altered =
      before !== undefined &&
      afterExercises !== undefined &&
      keysOf(before.exercises) !== keysOf(afterExercises)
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
          dayHeld === undefined
            ? undefined
            : sideOf(
                dayHeld,
                facts.goalEvents,
                altered && dayHeld === before ? dayHeld.exercises : undefined
              ),
        after:
          change.after === null
            ? undefined
            : sideOf(
                change.after,
                facts.goalEvents,
                altered ? afterExercises : undefined
              ),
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
    cannotAccept: acceptable
      ? undefined
      : heldWaits
        ? WAITS_FOR_PLAN
        : behind === 'unsent'
          ? WAITS_FOR_CHANGE
          : MOVED_ON,
    why,
    gist: why[0] ?? changes.find(({ why: lines }) => lines.length > 0)?.why[0],
    care: proposal.reasons.some(({ code }) => code === 'see-a-professional')
      ? SEE_A_PROFESSIONAL
      : undefined,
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
