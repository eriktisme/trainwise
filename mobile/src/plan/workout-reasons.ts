import type {
  InterruptionType,
  PlannedReason,
  PlannedWeek,
  PlannedWorkout,
  Priority,
  Restriction,
  WeekReasonForPhone,
} from '@repo/contracts'

import {
  formatDayOfYear,
  formatDuration,
  formatLongDay,
  keepTogether,
} from '@/format/format'

import { addDays, dateOf } from './days'
import { PHASE_NAMES } from './season'
import type { TradeOffFacts } from './trade-offs'
import { exerciseNameOf, inSentence } from './workout'

/** What a Workout's reasons name, as the phone holds it: the same as a trade-off's. */
export type WorkoutReasonFacts = TradeOffFacts

/** Why a Workout is in the plan, a sentence or more for each question. */
export interface WorkoutReasonLines {
  /** What it trains: its place in the Phase and its role in the Week. */
  readonly trains: readonly string[]
  /** Why it is on its day. */
  readonly day: readonly string[]
  /** Why it is this hard and this long. */
  readonly effort: readonly string[]
}

/** One reason in words, and, where it turns on a number, that number apart from the rest of its words. */
export interface WorkoutReason {
  readonly code: string
  readonly group: keyof WorkoutReasonLines
  readonly line: string
  /** "2 days" and "from your nearest other hard or long workout…", for a layout that leads with the number. */
  readonly lead?: { readonly number: string; readonly words: string }
}

/** A Workout's reasons, from the places it names in its Version's `reasons`. */
export const reasonsOfWorkout = (
  workout: Pick<PlannedWorkout, 'reasons'>,
  reasons: readonly PlannedReason[]
): PlannedReason[] =>
  (workout.reasons ?? []).flatMap((at) => {
    const found = reasons[at]
    return found === undefined ? [] : [found]
  })

type Params = PlannedReason['params']
type Group = keyof WorkoutReasonLines

const text = (params: Params, key: string) => String(params[key] ?? '')
const count = (params: Params, key: string) => Number(params[key] ?? 0)
const percent = (share: number) => `${Math.round(share * 100)}%`
const days = (n: number) => (n === 1 ? '1 day' : `${n} days`)
const capital = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1)
const weekday = (params: Params, key = 'weekday') => capital(text(params, key))
// A limit from a Pain Report names the pain, never time off the Athlete did not add.
const pain = (params: Params) => params.pain !== undefined

// What the kind of Week means for the Workouts in it, from the engine's Week kinds.
const WEEK_KIND_WORDS: Readonly<Record<string, string>> = {
  recovery: 'This week is lighter, so your body absorbs the weeks before.',
  taper: 'Training eases off, so you arrive at your goal event fresh.',
  event: 'Your goal event is this week, so the rest of it stays short.',
  'after-event': 'You are recovering from your goal event.',
  'b-event':
    'A smaller goal event falls this week, so training eases off around it.',
}

const INTENSITY_WORDS: Readonly<Record<string, string>> = {
  recovery: 'recovery',
  endurance: 'easy',
  tempo: 'tempo',
  'sweet-spot': 'sweet spot',
  threshold: 'threshold',
  vo2max: 'VO2max',
}

const ZONE_BY_WORDS: Readonly<Record<string, string>> = {
  power: 'power',
  pace: 'pace',
  'heart-rate': 'heart rate',
}

const SPORT_WORDS: Readonly<Record<string, string>> = {
  running: 'running',
  cycling: 'cycling',
}

const sport = (params: Params) =>
  SPORT_WORDS[text(params, 'sport')] ?? text(params, 'sport')

// How a reason names the Workout's own Sport, such as "long rides", "your riding" or "a cycling goal event".
const OWN_SPORT_WORDS: Readonly<
  Record<
    string,
    {
      readonly long: string
      readonly easy: string
      readonly doing: string
      readonly event: string
    }
  >
> = {
  running: {
    long: 'long run',
    easy: 'easy run',
    doing: 'running',
    event: 'a running goal event',
  },
  cycling: {
    long: 'long ride',
    easy: 'easy ride',
    doing: 'riding',
    event: 'a cycling goal event',
  },
}

/** "Tuesday 8 December", with the day and month never broken across lines. */
export const longDayOf = (date: string, today: string): string =>
  formatLongDay(dateOf(date), dateOf(today)).replace(/(\d) /, '$1\u00a0')

/** "1 h 30" or "45 min", from a reason's minutes, never broken across lines. */
export const minutesOf = (minutes: number): string =>
  keepTogether(formatDuration(minutes * 60))

// The morning's Readiness in its own words, for a change TrainWise offered from it rather than one the Athlete chose.
const forReadiness = (params: Params) =>
  `since your Readiness said ${text(params, 'judgement') === 'easy-only' ? 'easy only' : 'go easier'}`

const PRIORITY_WORDS: Readonly<Record<Priority, string>> = {
  A: 'an A',
  B: 'a B',
  C: 'a C',
}

const RESTRICTION_WORDS: Readonly<Record<Restriction, string>> = {
  'no-training': 'no training',
  'no-running': 'no running',
  'easy-only': 'easy training only',
  'easy-cycling-only': 'easy cycling only',
}

/** What the kind of the Week a `purpose` reason names means for its Workouts, or undefined for an ordinary Week. */
export const weekKindWords = (params: Params): string | undefined =>
  WEEK_KIND_WORDS[text(params, 'weekKind')]

/**
 * Each reason a Workout carries in words, in the engine's order with where it
 * sits in its Phase last; one this build has no words for is left out, and
 * one naming a Goal Event or time off since removed still reads, without its
 * name.
 */
export const workoutReasons = (
  reasons: readonly PlannedReason[],
  { goalEvents, timeOff, today }: WorkoutReasonFacts,
  /** The Workout's own Sport, which a reason about its long workout or its share of the week names. */
  workoutSport: string
): WorkoutReason[] => {
  const own = OWN_SPORT_WORDS[workoutSport] ?? {
    long: 'long workout',
    easy: 'easy workout',
    doing: 'training',
    event: 'a goal event',
  }
  const day = (date: string) => formatDayOfYear(dateOf(date), dateOf(today))
  const longDay = (date: string) => longDayOf(date, today)
  const event = (params: Params) => {
    const found = goalEvents.find(({ id }) => id === params.goalEvent)
    return found === undefined
      ? 'your goal event'
      : `${found.name} on ${day(found.date)}`
  }
  const away = (params: Params) => {
    const found = timeOff.find(({ id }) => id === params.interruption)
    return found === undefined
      ? 'your time off'
      : `your time off from ${day(found.startsOn)}`
  }

  // A sport swapped in carries no limit of its own, so the Restriction beside it says whether pain set it.
  const limitedByPain = reasons.some(
    ({ code, params }) => code === 'restriction' && pain(params)
  )
  // The Goal Event the Workout's Week builds towards, which a B or C race inside it is not.
  const anchor = reasons.find(({ code }) => code === 'purpose')?.params
    .goalEvent

  const WORDS: Readonly<
    Record<string, readonly [Group, (params: Params) => string]>
  > = {
    purpose: [
      'trains',
      (p) => {
        const phase = PHASE_NAMES[text(p, 'phase')] ?? text(p, 'phase')
        const towards =
          p.goalEvent === undefined ? '' : `, building towards ${event(p)}`
        const kind = WEEK_KIND_WORDS[text(p, 'weekKind')]
        return `Week ${count(p, 'week')} of ${count(p, 'weeks')} of your ${phase} Phase${towards}.${kind === undefined ? '' : ` ${kind}`}`
      },
    ],
    'goal-event': [
      'trains',
      (p) =>
        `This is ${event(p)}, ${PRIORITY_WORDS[text(p, 'priority') as Priority] ?? 'a'} event${p.goalEvent === anchor ? ', which your plan builds towards' : ''}.`,
    ],
    'hard-session': [
      'trains',
      (p) =>
        count(p, 'of') === 1
          ? 'The one hard workout of the week.'
          : `Hard workout ${count(p, 'number')} of ${count(p, 'of')} this week.`,
    ],
    opener: [
      'trains',
      (p) =>
        `A short, sharp workout ${days(count(p, 'days'))} before ${event(p)}, to keep your legs sharp without tiring them.`,
    ],
    'long-session': [
      'trains',
      (p) =>
        // The engine's aim before any cap, so a capped long workout can fall short of it.
        `The ${own.long} of the week, aiming at about ${percent(count(p, 'share'))} of your ${own.doing} this week.`,
    ],
    'long-session-trimmed': [
      'trains',
      (p) =>
        `The ${own.long} of the week, shorter than the ${minutesOf(count(p, 'least'))} TrainWise usually plans, so your week stays within its limits.`,
    ],
    'easy-session': [
      'trains',
      () => 'Easy volume, the base most of your training stands on.',
    ],
    'mobility-session': [
      'trains',
      (p) =>
        text(p, 'after') === 'rest'
          ? 'Short holds for your hips and legs, on a day with no other training, so they take nothing from it.'
          : 'Short holds for your hips and legs after an easy workout, so they take nothing from your training.',
    ],
    'cross-training': [
      'trains',
      (p) =>
        limitedByPain
          ? `Your pain rules out your usual sport for now, so you keep fit with ${sport(p)}.`
          : `Your time off rules out your usual sport, so you keep fit with ${sport(p)}.`,
    ],
    'preferred-day': [
      'day',
      (p) => `${weekday(p)} is one of the days you train.`,
    ],
    'double-day': [
      'day',
      (p) =>
        `${weekday(p)} is one of your double days, so it shares the day with another workout.`,
    ],
    'long-day': [
      'day',
      (p) =>
        text(p, 'weekday') === text(p, 'wanted')
          ? `${capital(own.long)}s go on ${weekday(p)}s.`
          : `${capital(own.long)}s usually go on ${weekday(p, 'wanted')}s, and this week it is on ${weekday(p)}.`,
    ],
    'hard-days-apart': [
      'day',
      (p) =>
        count(p, 'days') < 2
          ? 'It sits next to a long workout or goal event, as close as your days allow.'
          : `It is ${days(count(p, 'days'))} from your nearest other hard or long workout or goal event, so you come to it fresh.`,
    ],
    'strength-on-hard-day': [
      'day',
      () => 'Strength goes on a hard day, so your easy days stay easy.',
    ],
    'strength-away-from-key-days': [
      'day',
      () =>
        'Strength goes on an easy day with no hard or long workout the day after, so it does not spoil them.',
    ],
    'strength-before-long-session': [
      'day',
      () =>
        'No easy day had room away from your hard and long workouts, so strength goes the day before a long workout. It never goes the day before a hard workout or a goal event.',
    ],
    'around-goal-event': [
      'day',
      (p) => {
        const n = count(p, 'days')
        return n < 0
          ? `It is ${days(-n)} before ${event(p)}, so it stays easy.`
          : `It is ${days(n)} after ${event(p)}, so it stays easy while you recover.`
      },
    ],
    'easy-restart': [
      'day',
      (p) =>
        `The first ${days(count(p, 'days'))} after ${pain(p) ? 'your pain limit ends' : away(p)} stay easy, so you ease back in.`,
    ],
    moved: [
      'day',
      (p) => `Moved here from ${longDay(text(p, 'from'))}, as you chose.`,
    ],
    swapped: [
      'day',
      (p) => `Swapped here from ${longDay(text(p, 'from'))}, as you chose.`,
    ],
    'swapped-for-readiness': [
      'day',
      (p) =>
        `Swapped here from ${longDay(text(p, 'from'))}, ${forReadiness(p)}.`,
    ],
    rescheduled: [
      'day',
      (p) =>
        `Missed on ${longDay(text(p, 'from'))}, so it takes the place of an ${own.easy} this week.`,
    ],
    'confirm-race': [
      'day',
      (p) =>
        `You reported pain on ${longDay(text(p, 'reportedOn'))}, and the days around this race stay easy. Do you still want to race it?`,
    ],
    intensity: [
      'effort',
      (p) => {
        const name =
          INTENSITY_WORDS[text(p, 'intensity')] ??
          text(p, 'intensity').replaceAll('-', ' ')
        const by = ZONE_BY_WORDS[text(p, 'by')]
        return p.zone === undefined || by === undefined
          ? `Its main set is ${name}.`
          : `Its main set is ${name}, your zone ${count(p, 'zone')} by ${by}.`
      },
    ],
    'intervals-grow': [
      'effort',
      (p) => {
        const work =
          count(p, 'repeats') === 1
            ? `${count(p, 'workMinutes')} minutes`
            : `${count(p, 'repeats')}\u00a0×\u00a0${count(p, 'workMinutes')}\u00a0minutes`
        return `${work} of work, which grows through the Phase and is shortest in a lighter week.`
      },
    ],
    'week-load': [
      'effort',
      (p) => {
        const share = count(p, 'share')
        return share > 1
          ? `This week is harder, ${percent(share - 1)} above your usual training, which sets how long it is.`
          : share === 1
            ? 'This week holds your usual training, which sets how long it is.'
            : `This week is lighter, at ${percent(share)} of your usual training, which sets how long it is.`
      },
    ],
    'shortest-session': [
      'effort',
      (p) =>
        `${minutesOf(count(p, 'minutes'))}, the shortest workout TrainWise plans, so this week still has one.`,
    ],
    'builds-back': [
      'effort',
      () =>
        'Shortened so your training builds back gradually after the easier days.',
    ],
    'long-capped': [
      'effort',
      (p) =>
        p.goalEvent === undefined
          ? // The cap follows a Goal Event only in its own Sport, so one in the other Sport does not lift it.
            `Held at ${count(p, 'most')} minutes, the longest a ${own.long} gets without ${own.event}.`
          : `Held at ${count(p, 'most')} minutes, as long as ${event(p)} needs.`,
    ],
    'run-capped': [
      'effort',
      (p) =>
        count(p, 'longest') === 0
          ? `Kept to ${count(p, 'most')} minutes, as you have no run in the 30 days before it.`
          : `Kept to ${count(p, 'most')} minutes. Your runs get longer in small steps, and your longest in the 30 days before it is ${count(p, 'longest')} minutes.`,
    ],
    'work-capped': [
      'effort',
      (p) =>
        `Its work is held to ${percent(count(p, 'share'))} of your ${own.doing} this week.`,
    ],
    'hard-shortened': [
      'effort',
      (p) =>
        `Shortened, so hard work stays under ${percent(count(p, 'mostShare'))} of the week.`,
    ],
    restriction: [
      'effort',
      (p) => {
        const allows =
          RESTRICTION_WORDS[text(p, 'restriction') as Restriction] ??
          'only easy training'
        return pain(p)
          ? `Kept easy while your pain settles, with ${allows} for now.`
          : `Kept easy, since ${away(p)} allows ${allows}.`
      },
    ],
    shortened: [
      'effort',
      (p) => `Shortened from ${minutesOf(count(p, 'from'))}.`,
    ],
    eased: ['effort', () => 'Eased to a lighter version, as you chose.'],
    'eased-for-readiness': [
      'effort',
      (p) => `Eased to a lighter version, ${forReadiness(p)}.`,
    ],
    'shortened-for-readiness': [
      'effort',
      (p) =>
        `Shortened from ${minutesOf(count(p, 'from'))}, ${forReadiness(p)}.`,
    ],
    'makes-room': [
      'effort',
      (p) =>
        `Shortened from ${minutesOf(count(p, 'from'))} to make room for a missed workout this week.`,
    ],
    'room-for-test': [
      'effort',
      (p) =>
        `Shortened from ${minutesOf(count(p, 'from'))} to make room for your threshold test on ${longDay(text(p, 'on'))}, which is longer than the session it replaces.`,
    ],
    recovering: [
      'effort',
      (p) =>
        `Kept easy while you recover from ${event(p)}, through ${longDay(text(p, 'until'))}.`,
    ],
    'threshold-test': [
      'trains',
      (p) =>
        p.held === 'none'
          ? 'It gives you a first threshold power, so your rides can be planned in watts.'
          : `It measures your ${text(p, 'measure') === 'power' ? 'threshold power' : 'threshold pace'}, ${p.days === undefined ? 'which TrainWise has no date for' : `set ${days(count(p, 'days'))} ago`}, so your workouts are set from where you are now.`,
    ],
    'no-threshold': [
      'effort',
      (p) =>
        `By feel, since TrainWise has no threshold for your ${sport(p)} yet.`,
    ],
    'exercise-sized-from': [
      'effort',
      (p) =>
        `${text(p, 'title')} is from your Hevy list, so its sets, reps and rest are those of the ${inSentence(exerciseNameOf(text(p, 'from')))}, the closest exercise TrainWise has rules for.`,
    ],
    'exercise-liked': [
      'effort',
      (p) =>
        `You like ${text(p, 'title')}, so it is here in place of the ${inSentence(exerciseNameOf(text(p, 'from')))}, sized like it.`,
    ],
    'exercise-avoided': [
      'effort',
      (p) =>
        text(p, 'instead') === ''
          ? `You avoid the ${inSentence(exerciseNameOf(text(p, 'exercise')))}, and every exercise close to it is avoided or already here, so this session goes without.`
          : `You avoid the ${inSentence(exerciseNameOf(text(p, 'exercise')))}, so the ${inSentence(exerciseNameOf(text(p, 'instead')))} is here instead.`,
    ],
  }

  // The reasons that turn on one number, as that number and the words after it.
  const LEADS: Readonly<
    Record<
      string,
      (params: Params) => { number: string; words: string } | undefined
    >
  > = {
    'hard-days-apart': (p) =>
      count(p, 'days') < 2
        ? undefined
        : {
            number: days(count(p, 'days')),
            words:
              'from your nearest other hard or long workout or goal event, so you come to it fresh',
          },
    'around-goal-event': (p) => {
      const n = count(p, 'days')
      return n < 0
        ? { number: days(-n), words: `before ${event(p)}, so it stays easy` }
        : {
            number: days(n),
            words: `after ${event(p)}, so it stays easy while you recover`,
          }
    },
    'work-capped': (p) => ({
      number: percent(count(p, 'share')),
      words: `of your ${own.doing} this week is the most its work takes`,
    }),
    'hard-shortened': (p) => ({
      number: percent(count(p, 'mostShare')),
      words: 'of the week is the most hard work takes, so it is shortened',
    }),
    'run-capped': (p) => ({
      number: minutesOf(count(p, 'most')),
      words:
        count(p, 'longest') === 0
          ? 'is where your runs start, with none in the 30 days before it'
          : `is a small step from your longest run in the 30 days before it, ${minutesOf(count(p, 'longest'))}`,
    }),
    'long-capped': (p) => ({
      number: minutesOf(count(p, 'most')),
      words:
        p.goalEvent === undefined
          ? `is the longest a ${own.long} gets without ${own.event}`
          : `is as long as ${event(p)} needs`,
    }),
  }

  const said: WorkoutReason[] = []
  // Where it sits in its Phase comes last, after what the Workout itself is for.
  const ordered = [
    ...reasons.filter(({ code }) => code !== 'purpose'),
    ...reasons.filter(({ code }) => code === 'purpose'),
  ]
  for (const { code, params } of ordered) {
    const words = WORDS[code]
    if (words === undefined) continue
    const line = words[1](params)
    // Pain reported twice can ease the same days twice, which reads once.
    if (said.some((each) => each.line === line)) continue
    const lead = LEADS[code]?.(params)
    said.push({
      code,
      group: words[0],
      line,
      ...(lead === undefined ? {} : { lead }),
    })
  }
  return said
}

/**
 * Why a Workout is in the plan, in plain words, from the reasons the Training
 * Engine recorded for it, in the engine's order within each question, with
 * where it sits in its Phase last.
 */
export const workoutReasonLines = (
  reasons: readonly PlannedReason[],
  facts: WorkoutReasonFacts,
  workoutSport: string
): WorkoutReasonLines => {
  const lines: Record<Group, string[]> = { trains: [], day: [], effort: [] }
  for (const { group, line } of workoutReasons(reasons, facts, workoutSport))
    lines[group].push(line)
  return lines
}

type WeekWorkouts = {
  readonly workouts: readonly Pick<PlannedWorkout, 'sport' | 'kind'>[]
}

// Why time off keeps strength out of a Week, by the kind of time off.
const STRENGTH_TIME_OFF_WORDS: Readonly<Record<string, string>> = {
  injury: 'No strength this week while you recover from your injury.',
  illness: 'No strength this week while you recover from your illness.',
  surgery: 'No strength this week while you recover from your surgery.',
  pain: 'No strength this week while your pain settles.',
  holiday: 'No strength this week: your holiday takes the days it could go on.',
  travel: 'No strength this week: your travel takes the days it could go on.',
  busy: 'No strength this week: your busy days take the days it could go on.',
}

// Each Week reason the API sends, in words; a code added to the contract fails type-checking here until it has them.
const WEEK_WORDS: Readonly<
  Record<WeekReasonForPhone, (params: Params, week: WeekWorkouts) => string>
> = {
  'long-too-short': (params, week) => {
    const longSport = text(params, 'sport')
    const own = OWN_SPORT_WORDS[longSport]
    const long = own?.long ?? 'long workout'
    const minutes = count(params, 'minutes')
    const plans = `TrainWise plans a ${long} at ${minutesOf(count(params, 'least'))} or more`
    if (minutes <= 0)
      return `No ${long} this week: your week leaves no time for it, and ${plans}.`
    // From engine 1.18.0 these are the Week's easy minutes of the Sport; Versions from before count them before the Week is filled and trimmed.
    const left = `No ${long} this week: your week leaves about ${minutesOf(minutes)} for it, and ${plans}`
    // Under the least easy session, the time is dropped, not given to one.
    const easy = week.workouts.some(
      (workout) => workout.sport === longSport && workout.kind === 'easy'
    )
    return easy
      ? `${left}, so that time goes to ${own?.easy ?? 'easy workout'}s.`
      : `${left}.`
  },
  'strength-no-room': (params) => {
    const everyDay =
      'every training day has a hard or long workout or a race, or comes the day before one.'
    // In the Week the plan starts, the days before it read as free, so the line counts from the first.
    return params.from === undefined
      ? `No strength this week: ${everyDay}`
      : `No strength this week: from ${weekday(params, 'from')}, when your plan starts, ${everyDay}`
  },
  'strength-trimmed': (params) =>
    text(params, 'limit') === 'hours'
      ? 'No strength this week: it is left out so your week fits the hours you have.'
      : 'No strength this week: it is left out so your week does not build load faster than we plan for.',
  'strength-time-off': (params) =>
    Object.hasOwn(STRENGTH_TIME_OFF_WORDS, text(params, 'kind'))
      ? (STRENGTH_TIME_OFF_WORDS[text(params, 'kind')] as string)
      : 'No strength this week: your time off takes the days it could go on.',
  'strength-around-goal-event': () =>
    'No strength this week: it is kept off the days around your race.',
  'strength-turned-back': () =>
    'No strength this week: wherever it could go, it would cost the week some of its training.',
  'strength-made-way': (_, week) => {
    const doing = [
      ...new Set(
        week.workouts.flatMap(
          (workout) => OWN_SPORT_WORDS[workout.sport]?.doing ?? []
        )
      ),
    ]
    return `No strength this week: there is time for only a little training, so it goes to your ${doing.length === 0 ? 'other training' : doing.join(' and ')}.`
  },
  'mobility-no-room': (params) =>
    text(params, 'limit') === 'hours'
      ? 'No mobility this week: your other training fills the hours you have.'
      : 'No mobility this week: none of your training days is free or holds only easy training.',
  'no-session-fits': (params) =>
    text(params, 'limit') === 'hours'
      ? 'No training this week: even a short easy workout does not fit the hours you have left in it.'
      : text(params, 'limit') === 'days'
        ? 'No training this week: your training days in it are kept free, such as after a race.'
        : 'No training this week: even a short easy workout would build your load faster than we plan for.',
}

const isWeekReason = (code: string): code is WeekReasonForPhone =>
  Object.hasOwn(WEEK_WORDS, code)

/**
 * Why a Week holds what it does, from the places it names in its Version's
 * `reasons`; a reason this build has no words for is left out.
 */
export const weekReasonLines = (
  week: Pick<PlannedWeek, 'reasons'> & WeekWorkouts,
  reasons: readonly PlannedReason[]
): string[] =>
  reasonsOfWorkout(week, reasons).flatMap(({ code, params }) =>
    isWeekReason(code) ? [WEEK_WORDS[code](params, week)] : []
  )

/** Why time off leaves days with no Workouts, by the kind of time off, the same for a day and its Week. */
export const TIME_OFF_WHY: Readonly<Record<InterruptionType, string>> = {
  injury: 'Time off while you recover from your injury.',
  illness: 'Time off while you recover from your illness.',
  surgery: 'Time off while you recover from your surgery.',
  holiday: 'Time off for your holiday.',
  travel: 'Time off while you travel.',
  busy: 'Time off for your busy days.',
  gear: 'Time off while your gear is out of use.',
}

/**
 * Why a Week holds no Workouts, the same on Home and the Week: time off over
 * its days the Season Plan covers, or the Week's own reason; undefined for a
 * Week with Workouts, or one that does not say.
 */
export const whyNothingPlanned = (
  week: Pick<PlannedWeek, 'reasons' | 'startsOn'> & WeekWorkouts,
  season: { readonly startsOn: string; readonly endsOn: string },
  reasons: readonly PlannedReason[],
  timeOff: readonly {
    readonly type: InterruptionType
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
): string | undefined => {
  if (week.workouts.length > 0) return undefined
  const first =
    week.startsOn < season.startsOn ? season.startsOn : week.startsOn
  const sunday = addDays(week.startsOn, 6)
  const last = sunday > season.endsOn ? season.endsOn : sunday
  const away = timeOff.find(
    ({ startsOn, endsOn }) =>
      startsOn <= last && (endsOn === null || endsOn >= first)
  )
  if (away !== undefined) return TIME_OFF_WHY[away.type]
  const fits = reasonsOfWorkout(week, reasons).find(
    ({ code }) => code === 'no-session-fits'
  )
  return fits === undefined
    ? undefined
    : WEEK_WORDS['no-session-fits'](fits.params, week)
}

/** Why a what-if's Week holds what it does, from the reasons the API sends with it; it holds no Workouts, so none are looked at. */
export const scenarioWeekLines = (
  reasons: readonly PlannedReason[]
): string[] =>
  reasons.flatMap(({ code, params }) =>
    isWeekReason(code) ? [WEEK_WORDS[code](params, { workouts: [] })] : []
  )

/** Why a Missed Workout that is not hard or long is not made up, the same on the Week and in a Proposal. */
export const NOT_MADE_UP = 'Not made up: only hard and long sessions are moved.'

/** Why a hard or long Missed Workout is not made up: no later easy session of its Sport is left in its Week. */
export const noRoomFor = (missedSport: string): string =>
  `Not made up: no ${OWN_SPORT_WORDS[missedSport]?.easy ?? 'easy session'} is left this week to swap it into.`

/** How TrainWise answered a Missed Workout without a Proposal, from its reasons; a code this build has no words for is left out. */
export const missedLines = (
  reasons: readonly PlannedReason[],
  missedSport: string
): string[] =>
  reasons.flatMap(({ code, params }) =>
    code === 'skipped'
      ? [
          text(params, 'why') === 'not-made-up'
            ? NOT_MADE_UP
            : noRoomFor(missedSport),
        ]
      : []
  )
