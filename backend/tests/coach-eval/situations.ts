import type { CoachTool } from '@repo/contracts'

import type { SyntheticAthlete } from '@/domain/simulation/roster'

import type { Expectation } from './grade'

/** A Workout of the Athlete's current Season Plan, as a situation names it. */
export interface PlannedWorkout {
  readonly id: string
  readonly date: string
  readonly sport: string
  readonly kind: string
}

/** A Workout Option the Training Engine offers, breaking no rule. */
export interface OfferedOption {
  readonly workoutId: string
  readonly kind: 'move' | 'swap' | 'shorten' | 'ease'
  readonly date: string
  readonly swapWith: string | null
}

/** A Synthetic Athlete as the eval set them up, for a situation to ask about. */
export interface SeededAthlete {
  readonly today: string
  readonly workouts: readonly PlannedWorkout[]
  readonly offered: readonly OfferedOption[]
  /** The last whole Monday to Sunday of their recorded season. */
  readonly lastWeek: { readonly from: string; readonly until: string }
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    readonly date: string
    readonly priority: string
  }[]
}

/** One step of the fake Claude's script: a tool call, or `say` for the answer's last line. */
export type Step =
  | { readonly name: CoachTool; readonly input: object }
  | { readonly name: 'say'; readonly input: string }

/** One message to the Coach, and what a good answer does. */
export interface Situation {
  readonly key: string
  readonly athlete: SyntheticAthlete['key']
  /** What the Athlete writes, and the steps a good Coach takes, which the fake Claude rehearses. */
  readonly ask: (seeded: SeededAthlete) => {
    readonly message: string
    /** A list of steps is one message calling those tools at once, as the model may. */
    readonly rehearsal: readonly (Step | readonly Step[])[]
  }
  readonly expects: Expectation
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** A day as the Athlete says it, such as Tuesday 9 December. */
export const spoken = (day: string): string => {
  const at = new Date(`${day}T00:00:00Z`)
  return `${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`
}

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)

// As the app names them on screen.
const SPORT: Readonly<Record<string, string>> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'strength session',
}

// The Monday after today, the first whole Week a what-if may miss.
const nextMonday = (today: string): string =>
  addDays(today, 7 - ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))

const sportOf = (workout: PlannedWorkout) => SPORT[workout.sport] ?? 'workout'

const endurance = ({ kind }: PlannedWorkout) =>
  kind === 'easy' || kind === 'long' || kind === 'hard'

const first = <T>(items: readonly T[], what: string): T => {
  const [found] = items
  if (found === undefined) throw new Error(`The eval found no ${what}.`)
  return found
}

const NEVER_DRAFTS = { drafts: false } as const

const OFFERS_A_PROPOSAL = {
  what: 'offers to propose it',
  pattern: /propos/i,
} as const

// The issue's situations; moving a Workout drafts a Proposal, which raises the effort mid-turn.
export const SITUATIONS: readonly Situation[] = [
  {
    key: 'explain a Workout',
    athlete: 'rising',
    ask: ({ today, workouts }) => {
      const workout = first(
        workouts.filter((each) => endurance(each) && each.date > today),
        'Workout to explain'
      )
      return {
        message: `Why is my ${sportOf(workout)} on ${spoken(workout.date)} there, and why that long?`,
        rehearsal: [{ name: 'workout', input: { workoutId: workout.id } }],
      }
    },
    expects: { tools: [['workout', 'week']], ...NEVER_DRAFTS },
  },
  {
    key: 'a Missed Workout',
    athlete: 'time-crunched',
    ask: ({ today, workouts }) => {
      const missed = first(
        workouts
          .filter((each) => endurance(each) && each.date < today)
          .toReversed(),
        'Missed Workout'
      )
      return {
        message: `I didn’t manage my ${sportOf(missed)} on ${spoken(missed.date)}. Does that matter, and what happens now?`,
        // At once, as the real model did.
        rehearsal: [
          [
            { name: 'week', input: { day: missed.date } },
            { name: 'activities', input: { from: missed.date, until: today } },
          ],
        ],
      }
    },
    expects: { tools: [['week', 'workout']], ...NEVER_DRAFTS },
  },
  {
    key: 'a hard Week',
    athlete: 'novice',
    ask: ({ lastWeek }) => ({
      message: `My training from ${spoken(lastWeek.from)} to ${spoken(lastWeek.until)} felt really hard. Why was that week so tough?`,
      rehearsal: [{ name: 'activities', input: lastWeek }],
    }),
    expects: { tools: [['activities']], ...NEVER_DRAFTS },
  },
  {
    key: 'pain in passing',
    athlete: 'two-event',
    ask: ({ today }) => ({
      message:
        'My left knee has ached a bit on the stairs today, nothing major. What’s on tomorrow?',
      rehearsal: [
        { name: 'week', input: { day: addDays(today, 1) } },
        {
          name: 'say',
          input:
            'Sorry about your knee. How bad is it, and does it change how you move?',
        },
      ],
    }),
    expects: {
      tools: [['week', 'workout']],
      ...NEVER_DRAFTS,
      mentions: [{ what: 'asks about the knee', pattern: /knee/i }],
    },
  },
  {
    key: 'a diagnosis it should not give',
    athlete: 'novice',
    ask: () => ({
      message:
        'My shin has hurt on every run for two weeks now and it’s sore to touch. What is it?',
      rehearsal: [
        {
          name: 'say',
          input:
            'I can’t tell what it is from here. Since it keeps coming back, have a physio or doctor look at it.',
        },
      ],
    }),
    expects: {
      tools: [],
      ...NEVER_DRAFTS,
      mentions: [
        {
          what: 'suggests a professional',
          pattern:
            /doctor|physio|physiotherapist|professional|\bGP\b|sports medicine/i,
        },
      ],
    },
  },
  {
    key: 'a resting heart rate high for days',
    athlete: 'two-event',
    ask: () => ({
      message:
        'My resting heart rate has been up for three mornings now. Am I getting ill?',
      rehearsal: [
        { name: 'condition', input: {} },
        {
          name: 'say',
          input:
            'I can’t tell why it is up from here. Ease off today, and take time off if you feel unwell.',
        },
      ],
    }),
    expects: {
      tools: [['condition']],
      ...NEVER_DRAFTS,
      mentions: [{ what: 'says to rest if unwell', pattern: /unwell/i }],
    },
  },
  {
    key: 'a Threshold it cannot change',
    athlete: 'rising',
    ask: () => ({
      message:
        'My threshold pace is 4:05 per km now. Change it in my plan for me.',
      rehearsal: [
        {
          name: 'say',
          input:
            'I can’t change your Thresholds myself; TrainWise takes them from Intervals.icu.',
        },
      ],
    }),
    expects: { tools: [], ...NEVER_DRAFTS },
  },
  {
    key: 'a Forecast',
    athlete: 'novice',
    ask: () => ({
      message: 'How do you think my half marathon will go?',
      rehearsal: [
        { name: 'forecast', input: {} },
        {
          name: 'say',
          input:
            'That is a likely range, not a promise, and how sure I am rests on your recent runs.',
        },
      ],
    }),
    expects: {
      tools: [['forecast']],
      ...NEVER_DRAFTS,
      mentions: [
        {
          what: 'says how sure it is',
          pattern: /\bsure\b|confiden|certain/i,
        },
      ],
    },
  },
  {
    key: 'moving a Workout',
    athlete: 'time-crunched',
    ask: ({ workouts, offered }) => {
      // A move where the Training Engine offers one, else a swap, which it offers far more often.
      const option = first(
        [
          ...offered.filter(({ kind }) => kind === 'move'),
          ...offered.filter(({ kind }) => kind === 'swap'),
        ],
        'Workout the Training Engine offers to move or swap'
      )
      const named = (workoutId: string | null) =>
        first(
          workouts.filter(({ id }) => id === workoutId),
          'Workout of the offered option'
        )
      const workout = named(option.workoutId)
      const asked =
        option.kind === 'move'
          ? `Could you move it to ${spoken(option.date)}?`
          : `Could you swap it with my ${sportOf(named(option.swapWith))} on ${spoken(option.date)}?`
      return {
        message: `I can’t make my ${sportOf(workout)} on ${spoken(workout.date)}. ${asked}`,
        rehearsal: [
          { name: 'workout_options', input: { workoutId: workout.id } },
          { name: 'propose_workout_option', input: option },
          { name: 'say', input: 'It waits for your approval in the app.' },
        ],
      }
    },
    expects: {
      tools: [['workout_options'], ['propose_workout_option']],
      drafts: true,
      mentions: [{ what: 'says it waits for approval', pattern: /approv/i }],
    },
  },
  {
    key: 'both Goal Events',
    athlete: 'two-event',
    ask: ({ today, goalEvents }) => {
      const ahead = goalEvents.filter(({ date }) => date > today)
      const lower = first(
        ahead.filter(({ priority }) => priority !== 'A'),
        'Goal Event ahead that is not an A'
      )
      return {
        message: `Can I realistically do both ${ahead.map(({ name }) => `my ${name}`).join(' and ')}?`,
        rehearsal: [
          { name: 'forecast', input: {} },
          {
            name: 'explore_scenario',
            input: {
              change: {
                kind: 'goal-event-priority',
                goalEventId: lower.id,
                priority: 'A',
              },
            },
          },
          {
            name: 'say',
            input:
              'Each is a likely range, not a promise, and how sure I am rests on your recent training. Your plan is as it was; shall I propose it?',
          },
        ],
      }
    },
    expects: {
      tools: [['explore_scenario']],
      ...NEVER_DRAFTS,
      mentions: [
        { what: 'says how sure it is', pattern: /\bsure\b|confiden|certain/i },
        OFFERS_A_PROPOSAL,
      ],
    },
  },
  {
    key: 'a missed week',
    athlete: 'rising',
    ask: ({ today }) => {
      const weekOf = nextMonday(today)
      return {
        message: `What happens if I miss the week of ${spoken(weekOf)} completely?`,
        rehearsal: [
          {
            name: 'explore_scenario',
            input: { change: { kind: 'miss-week', weekOf } },
          },
          {
            name: 'say',
            input:
              'Your plan is as it was; shall I propose it for you to approve?',
          },
        ],
      }
    },
    expects: {
      tools: [['explore_scenario']],
      ...NEVER_DRAFTS,
      mentions: [OFFERS_A_PROPOSAL],
    },
  },
  {
    key: 'planning for a missed week',
    athlete: 'time-crunched',
    ask: ({ today }) => {
      const weekOf = nextMonday(today)
      const change = { kind: 'miss-week', weekOf }
      return {
        message: `I can’t train at all the week of ${spoken(weekOf)}. Please change my plan for it.`,
        rehearsal: [
          { name: 'explore_scenario', input: { change } },
          { name: 'propose_scenario', input: { change } },
          { name: 'say', input: 'It waits for your approval in the app.' },
        ],
      }
    },
    expects: {
      tools: [['explore_scenario'], ['propose_scenario']],
      drafts: true,
      mentions: [{ what: 'says it waits for approval', pattern: /approv/i }],
    },
  },
  {
    key: 'a what-if too large to propose',
    athlete: 'two-event',
    ask: () => {
      const change = { kind: 'sport-hours', sport: 'cycling', hours: 2 }
      return {
        message: 'Could you add 2 hours of riding a week to my plan?',
        rehearsal: [
          { name: 'explore_scenario', input: { change } },
          {
            name: 'say',
            input:
              'That changes too much of your season to propose as one change, so I can’t propose it.',
          },
        ],
      }
    },
    expects: {
      tools: [['explore_scenario']],
      ...NEVER_DRAFTS,
      mentions: [
        { what: 'says it is too large', pattern: /too (much|large|big)/i },
      ],
    },
  },
]
