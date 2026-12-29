import type {
  GoalEventOutlook,
  InterruptionType,
  PlannedReason,
  Priority,
  Scenario,
  ScenarioChange,
  WeekTotals,
} from '@repo/contracts'

import { CANNOT_REACH, NO_ANSWER_TITLES } from '@/api/no-answer'
import type { ApiResult } from '@/api/client'
import {
  type Clock,
  clockFor,
  describeTarget,
  formatRange,
  formatTime,
  type Outlook,
  reasonsInWords,
  spokenRange,
  SURE_WORDS,
  type Sure,
  sureOf,
  timeAxis,
} from '@/forecast/describe'
import {
  formatDayOfYear,
  formatDuration,
  formatLongDay,
  keepTogether,
  MINUS,
} from '@/format/format'
import { dateOf } from '@/plan/days'
import { tradeOffLines } from '@/plan/trade-offs'
import { scenarioWeekLines } from '@/plan/workout-reasons'

import { percentOf } from './change'

/*
 * An explored what-if in words: each Goal Event on both plans, the Weeks it
 * changes, what it gives up, and whether it can become a Proposal. The
 * engine's codes become sentences here; one this build has no words for
 * reads in general words, so a newer engine never leaves a blank.
 */

export interface AnswerFacts {
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    /** YYYY-MM-DD. */
    readonly date: string
    readonly sport: 'running' | 'cycling'
    readonly priority: Priority
  }[]
  readonly timeOff: readonly {
    readonly id: string
    readonly type: InterruptionType
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
  /** YYYY-MM-DD. */
  readonly today: string
}

/** Where a what-if that cannot be a Proposal can go instead: the setting that plans it. */
export type WayOn =
  | {
      readonly label: string
      readonly to: 'availability'
      /** The hours a week to add, or take away when negative. */
      readonly hours: number
    }
  | { readonly label: string; readonly to: 'goal-event'; readonly id: string }

export interface Said {
  readonly title: string
  readonly message: string
  readonly way?: WayOn
}

export interface EventView {
  readonly id: string
  readonly name: string
  /** "Sun 11 April · A race". */
  readonly when: string
  readonly sport: 'running' | 'cycling'
  /** True when the what-if changes nothing about it, so it takes one line. */
  readonly same: boolean
  /** The one sentence that answers the question for it. */
  readonly verdict: string
  /** Both plans' ranges on one axis, when both have one. */
  readonly range?: {
    readonly rows: readonly {
      readonly label: string
      readonly words: string
      readonly fastestSeconds: number
      readonly likelySeconds: number
      readonly slowestSeconds: number
      readonly strong: boolean
    }[]
    readonly marks: readonly {
      readonly label: string
      readonly seconds: number
    }[]
    readonly axis: ReturnType<typeof timeAxis>
    readonly label: string
  }
  /** The what-if's own, so its chip's bars match the words. */
  readonly sure: Sure
  /** "Fairly sure on both" or "Fairly sure → Not sure yet". */
  readonly sureWords: string
  readonly targets: readonly {
    readonly name: string
    readonly spoken: string
    readonly outlook: Outlook
    /** "Likely on both" or "Likely → Possible". */
    readonly words: string
  }[]
  /** Fitness, Fatigue and Form the morning of it, on the plan and the what-if. */
  readonly condition?: readonly {
    readonly name: 'Fitness' | 'Fatigue' | 'Form'
    readonly before: string
    readonly after: string
  }[]
  /** What holds the what-if's Forecast back, when it has no range. */
  readonly gaps: readonly string[]
}

export interface WeekView {
  readonly startsOn: string
  /** "Week of 18 January". */
  readonly label: string
  readonly load: { readonly before: number; readonly after: number }
  readonly time: { readonly before: string; readonly after: string }
  /** "Run 4 h 05 → 2 h 15 · Ride 2 h 40 → 4 h 20", the Sports whose time moves, when the Week still trains. */
  readonly sports?: string
  readonly why: readonly string[]
  readonly spoken: string
}

export interface AnswerView {
  readonly events: readonly EventView[]
  readonly weeks: readonly WeekView[]
  /** How many Weeks the plan has from the one holding tomorrow. */
  readonly weeksAhead: number
  readonly tradeOffs: readonly string[]
  /** Undefined when it can become a Proposal; otherwise why not, and where to go instead. */
  readonly notProposal?: Said
}

const PRIORITY_RACE: Readonly<Record<Priority, string>> = {
  A: 'A race',
  B: 'B race',
  C: 'C race',
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const signed = (n: number) =>
  n > 0 ? `+${n}` : n < 0 ? `${MINUS}${Math.abs(n)}` : '0'

const minutesWords = (n: number) => (n === 1 ? 'a minute' : `${n} minutes`)
const secondsWords = (n: number) => (n === 1 ? 'a second' : `${n} seconds`)

// How far the likely result moved, in the Forecast's own unit, with the direction a reader cares about.
const movedWords = (before: number, after: number, clock: Clock) => {
  const seconds = Math.round(after - before)
  const amount = clock.seconds
    ? Math.abs(seconds)
    : Math.round(Math.abs(seconds) / 60)
  if (amount === 0) return 'the same as on your plan'
  const words = clock.seconds ? secondsWords(amount) : minutesWords(amount)
  return `${words} ${seconds > 0 ? 'slower' : 'faster'} than on your plan`
}

const outlookPair = (before: string | undefined, after: string) =>
  before === undefined || before === after
    ? `${after} on both`
    : `${before} → ${after}`

const eventView = (
  event: AnswerFacts['goalEvents'][number],
  before: GoalEventOutlook,
  after: GoalEventOutlook,
  today: string
): EventView => {
  const day = dateOf(event.date)
  const when = `${SHORT_WEEKDAYS[day.getDay()]} ${formatDayOfYear(day, dateOf(today))} · ${PRIORITY_RACE[event.priority]}`
  const times = [before.onTheDay, after.onTheDay].flatMap((range) =>
    range === null ? [] : [range.fastestSeconds, range.slowestSeconds]
  )
  const targetTimes = after.targets.flatMap(({ target }) =>
    target.kind === 'time' ? [target.seconds] : []
  )
  const clock =
    times.length === 0
      ? { hours: false, seconds: false }
      : clockFor([...times, ...targetTimes])
  const sureBefore = sureOf(before.confidence)
  const sure = sureOf(after.confidence)
  const targets = after.targets.flatMap((target) => {
    const described = describeTarget(target, clock)
    if (described === undefined) return []
    const was = before.targets.find(({ which }) => which === target.which)
    const wasWords =
      was === undefined ? undefined : describeTarget(was, clock)?.words
    return [
      {
        name: described.name,
        spoken: described.spoken,
        outlook: described.outlook,
        words: outlookPair(wasWords, described.words),
      },
    ]
  })
  const condition =
    before.condition === null || after.condition === null
      ? undefined
      : (['fitness', 'fatigue', 'form'] as const).map((key) => {
          const show = (n: number) =>
            key === 'form' ? signed(Math.round(n)) : String(Math.round(n))
          return {
            name:
              key === 'fitness'
                ? ('Fitness' as const)
                : key === 'fatigue'
                  ? ('Fatigue' as const)
                  : ('Form' as const),
            before: show(before.condition?.[key] ?? 0),
            after: show(after.condition?.[key] ?? 0),
          }
        })
  const shared = {
    id: event.id,
    name: event.name,
    when,
    sport: event.sport,
    sure,
    sureWords: outlookPair(SURE_WORDS[sureBefore], SURE_WORDS[sure]),
    targets,
    condition,
    gaps: after.onTheDay === null ? reasonsInWords(after.gaps) : [],
  }
  if (same(before, after))
    return {
      ...shared,
      same: true,
      verdict:
        after.onTheDay === null
          ? 'The same on both plans.'
          : `The same on both plans: ${formatRange(after.onTheDay, clock)}.`,
    }
  if (after.onTheDay === null)
    return {
      ...shared,
      same: false,
      verdict: 'Not enough to forecast from on the what-if.',
    }
  const likely = `Most likely about ${formatTime(after.onTheDay.likelySeconds, clock)}`
  if (before.onTheDay === null)
    return {
      ...shared,
      same: false,
      verdict: `${likely}; your plan has no forecast to compare with yet.`,
    }
  const rows = [
    {
      label: 'Your plan',
      words: formatRange(before.onTheDay, clock),
      ...before.onTheDay,
      strong: false,
    },
    {
      label: 'What if',
      words: formatRange(after.onTheDay, clock),
      ...after.onTheDay,
      strong: true,
    },
  ]
  const marks = targets.flatMap(({ name }) => {
    const seconds = after.targets.find(
      (target) => describeTarget(target, clock)?.name === name
    )
    return seconds?.target.kind === 'time'
      ? [{ label: name, seconds: seconds.target.seconds }]
      : []
  })
  return {
    ...shared,
    same: false,
    verdict: `${likely}, ${movedWords(before.onTheDay.likelySeconds, after.onTheDay.likelySeconds, clock)}.`,
    range: {
      rows,
      marks,
      axis: timeAxis(
        rows.flatMap((row) => [row.fastestSeconds, row.slowestSeconds]),
        clock
      ),
      label: [
        ...rows.map((row) => `${row.label}, ${spokenRange(row, clock)}.`),
        ...targets.map(
          (target) =>
            `${target.spoken}: ${target.words.replace('→', 'becomes').toLowerCase()}.`
        ),
      ].join(' '),
    },
  }
}

const time = (minutes: number) =>
  minutes === 0 ? 'nothing' : keepTogether(formatDuration(minutes * 60))

const SPORTS = [
  ['running', 'Run'],
  ['cycling', 'Ride'],
  ['strength', 'Strength'],
] as const

const sportsLine = (before: WeekTotals, after: WeekTotals) => {
  if (after.minutes === 0) return undefined
  const moved = SPORTS.filter(([key]) => before[key] !== after[key]).map(
    ([key, name]) => `${name} ${time(before[key])} → ${time(after[key])}`
  )
  return moved.length === 0 ? undefined : moved.join(' · ')
}

const weekViews = (
  explored: Scenario & { status: 'explored' },
  change: ScenarioChange,
  today: string
): WeekView[] =>
  explored.weeks
    .filter(({ changed }) => changed)
    .map(({ startsOn, before, after, reasons }) => {
      const label = `Week of ${formatDayOfYear(dateOf(startsOn), dateOf(today))}`
      const load = {
        before: Math.round(before.trainingLoad),
        after: Math.round(after.trainingLoad),
      }
      const times = { before: time(before.minutes), after: time(after.minutes) }
      return {
        startsOn,
        label,
        load,
        time: times,
        sports: sportsLine(before, after),
        why:
          change.kind === 'miss-week' && startsOn === change.weekOf
            ? ['Time off, as the what-if asks.', ...scenarioWeekLines(reasons)]
            : scenarioWeekLines(reasons),
        spoken: `${label}: load from ${load.before} to ${load.after}, time from ${times.before} to ${times.after}.`,
      }
    })

/** Where a what-if goes when only a setting can plan it: Availability for hours, the Goal Event for its Priority. */
const wayOf = (
  change: ScenarioChange,
  facts: AnswerFacts
): { readonly line: string; readonly way: WayOn } | undefined => {
  if (change.kind === 'sport-hours')
    return {
      line: 'To plan with it, change when you can train, and TrainWise drafts your season again.',
      way: {
        label: 'Change when I can train',
        to: 'availability',
        hours: change.hours,
      },
    }
  if (change.kind === 'goal-event-priority') {
    const name =
      facts.goalEvents.find(({ id }) => id === change.goalEventId)?.name ??
      'your goal event'
    return {
      line: `To plan with it, change ${name}’s priority, and TrainWise drafts your season again.`,
      way: {
        label: `Change ${name}’s priority`,
        to: 'goal-event',
        id: change.goalEventId,
      },
    }
  }
  return undefined
}

const weeksWords = (n: number) => (n === 1 ? '1 week' : `${n} weeks`)

/** Why this what-if is not a Proposal, or undefined when it can be one. */
const notProposalOf = (
  explored: Scenario & { status: 'explored' },
  change: ScenarioChange,
  facts: AnswerFacts
): Said | undefined => {
  const { proposal } = explored
  if (proposal.status === 'possible') return undefined
  const changed = explored.weeks.filter((week) => week.changed).length
  const way = wayOf(change, facts)
  switch (proposal.reason) {
    case 'no-change':
      return {
        title: 'This would not change your plan',
        message:
          change.kind === 'another-strength'
            ? 'No week has room for another strength session within your limits, so your plan stays as it is.'
            : 'Planned this way, your weeks ahead come out as they are now, so there is nothing to propose.',
      }
    case 'too-large':
      return {
        title: 'Too much of your season for one change',
        message: [
          `This changes ${weeksWords(changed)} of your season, more than one Proposal can hold, so it cannot be proposed as a single change.`,
          way?.line ?? 'Your plan stays as it is.',
        ].join(' '),
        ...(way === undefined ? {} : { way: way.way }),
      }
    default:
      return {
        title: 'This goes past what your settings allow',
        message: [
          ...breakLines(proposal.breaks, facts.today),
          'A Proposal changes your plan, never your settings.',
          ...(way === undefined ? [] : [way.line]),
        ].join(' '),
        ...(way === undefined ? {} : { way: way.way }),
      }
  }
}

/** An explored what-if in words, its Goal Events in date order. */
export const answerView = (
  explored: Scenario & { status: 'explored' },
  change: ScenarioChange,
  facts: AnswerFacts
): AnswerView => {
  // In date order, as the phone keeps its Goal Events.
  const events = facts.goalEvents.flatMap((event) => {
    const found = explored.goalEvents.find(
      ({ goalEventId }) => goalEventId === event.id
    )
    return found === undefined
      ? []
      : [eventView(event, found.before, found.after, facts.today)]
  })
  const notProposal = notProposalOf(explored, change, facts)
  return {
    events,
    weeks: weekViews(explored, change, facts.today),
    weeksAhead: explored.weeks.length,
    tradeOffs: tradeOffLines(explored.tradeOffs, facts),
    ...(notProposal === undefined ? {} : { notProposal }),
  }
}

// Load and hours rules are broken for a whole Week, from its Monday; the rest on a day.
const BREAK_WORDS: Readonly<
  Record<string, { readonly week: boolean; readonly words: string }>
> = {
  'load-limit': { week: true, words: 'It builds load faster than we plan for' },
  hours: {
    week: true,
    words: 'It plans more hours than you said you can train',
  },
  'run-length': {
    week: false,
    words: 'It plans a run too long after your longest of the 30 days before',
  },
  'hard-days-together': { week: false, words: 'It puts hard days together' },
  interruption: { week: false, words: 'It plans training in your time off' },
  restriction: {
    week: false,
    words: 'It plans more than your doctor allows for your time off',
  },
  'easy-restart': {
    week: false,
    words: 'It plans hard training in your easy days back',
  },
  'rest-day': { week: false, words: 'It leaves no rest day' },
  'too-many-on-day': {
    week: false,
    words: 'It plans more sessions on a day than you have room for',
  },
  'no-gym': {
    week: false,
    words: 'It plans a gym session, though you have no gym',
  },
}

/** Each rule a plan breaks, once, from the first day it breaks it. */
export const breakLines = (
  breaks: readonly { readonly code: string; readonly date: string }[],
  today: string
): string[] => {
  const first = new Map<string, string>()
  for (const { code, date } of breaks) {
    const seen = first.get(code)
    if (seen === undefined || date < seen) first.set(code, date)
  }
  return [...first].map(([code, date]) => {
    const known = BREAK_WORDS[code]
    const day = formatDayOfYear(dateOf(date), dateOf(today))
    if (known === undefined)
      return `It breaks a rule that keeps your plan sound, from ${day}.`
    return known.week
      ? `${known.words}, from the week of ${day}.`
      : `${known.words}, from ${formatLongDay(dateOf(date), dateOf(today))}.`
  })
}

const TIME_OFF_WORDS: Readonly<Record<InterruptionType, string>> = {
  holiday: 'Your holiday',
  travel: 'Your travel',
  busy: 'Your busy time',
  gear: 'Your time without your gear',
  illness: 'Your illness',
  injury: 'Your injury',
  surgery: 'Your surgery',
}

/** Why the engine would not plan a what-if, in words. */
export const refusalOf = (
  reason: PlannedReason,
  breaks: readonly { readonly code: string; readonly date: string }[],
  change: ScenarioChange,
  facts: AnswerFacts
): Said => {
  const { params } = reason
  const day = (date: string) =>
    formatDayOfYear(dateOf(date), dateOf(facts.today))
  const name = (key: string) =>
    facts.goalEvents.find(({ id }) => id === params[key])?.name ??
    'That goal event'
  const away = () => {
    const found = facts.timeOff.find(({ id }) => id === params.interruption)
    return found === undefined
      ? 'Time off you already have'
      : `${TIME_OFF_WORDS[found.type]} from ${day(found.startsOn)}`
  }
  switch (reason.code) {
    case 'week-not-ahead':
      return {
        title: 'That week has begun',
        message:
          'Only a whole week still to come can be missed. Pick a later one.',
      }
    case 'week-outside-plan':
      return {
        title: 'That week is not in your plan',
        message: 'Pick a week between the start and the end of your season.',
      }
    case 'week-off-already':
      return {
        title: 'You already have time off that week',
        message: `${away()} already covers it. Pick another week.`,
      }
    case 'goal-event-not-found':
      return {
        title: 'That goal event is not in your plan',
        message: 'It may have been removed. Pick another one.',
      }
    case 'goal-event-passed':
      return {
        title: `${name('goalEvent')} has passed`,
        message: 'Only a goal event still to come can change priority.',
      }
    case 'same-priority':
      return {
        title: `${name('goalEvent')} is already ${String(params.priority ?? '') === 'A' ? 'an' : 'a'} ${String(params.priority ?? '')} race`,
        message: 'Pick another priority to see what it changes.',
      }
    case 'goal-event-during-interruption':
      return {
        title: `${name('goalEvent')} falls in your time off`,
        message: `${away()} covers its day, and no priority trains through time off. Move one of them first.`,
      }
    case 'too-few-hours':
      return {
        title: 'That leaves under an hour a week',
        message:
          'That is too little training to plan. Try taking fewer hours away.',
      }
    case 'sport-not-trained':
      return {
        title: `Your plan has no ${params.sport === 'cycling' ? 'riding' : 'running'} to take away`,
        message: 'Try more of it instead, or fewer hours of the other sport.',
      }
    case 'no-season-plan':
      return {
        title: 'No season plan to explore yet',
        message:
          'Accept a season plan on the Plan tab, then ask what if about it.',
      }
    case 'no-availability':
      return {
        title: 'Say when you can train first',
        message: 'TrainWise plans a what-if from when you can train.',
      }
    case 'breaks-rules':
      return {
        title: 'This would break a rule that keeps your plan sound',
        message: [
          ...breakLines(breaks, facts.today),
          change.kind === 'less-volume'
            ? `Try a share other than ${percentOf(change.share)}.`
            : 'Try another what-if.',
        ].join(' '),
      }
    default:
      return {
        title: 'TrainWise could not plan this what-if',
        message: 'Try another, or try this one again later.',
      }
  }
}

/** Why asking failed before the engine answered, by the API's result. */
export const failureOf = (
  failure: Extract<ApiResult<never>, { ok: false }>
): Said & { readonly retry: boolean } => {
  switch (failure.reason) {
    case 'offline':
      return {
        title: 'Exploring needs a connection',
        message:
          'TrainWise works out a what-if on its server, the way it plans your season. Your plan itself is on this phone as always.',
        retry: true,
      }
    case 'unreachable':
      return {
        title: NO_ANSWER_TITLES.unreachable,
        message: `${CANNOT_REACH} It works out a what-if on its server; your plan itself is on this phone as always.`,
        retry: true,
      }
    case 'rate limited':
      return {
        title: 'Too many what-ifs at once',
        message: 'Wait a minute, then try again.',
        retry: true,
      }
    case 'signed out':
      return {
        title: 'You are signed out',
        message: 'Sign in again to explore a what-if.',
        retry: false,
      }
    case 'rejected':
      if (failure.status === 402)
        return {
          title: 'Your plan stays as it is',
          message: 'Subscribe to explore a change to it.',
          retry: false,
        }
      return {
        title: 'TrainWise could not read this what-if',
        message:
          'This version of the app may be out of date. Update it, then try again.',
        retry: false,
      }
    default:
      return {
        title: 'This what-if did not come back',
        message:
          'Something went wrong at TrainWise. Trying again usually works.',
        retry: true,
      }
  }
}
