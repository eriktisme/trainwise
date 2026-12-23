import type { DayRule } from './calendar'
import { byText, dayOf, WEEKDAYS } from './days'
import { exercisesFor } from './exercises'
import { type ExercisePreferences, withPreferences } from './preferences'
import type {
  EnduranceSport,
  GoalEvent,
  SportThresholds,
  StrengthHistory,
} from './inputs'
import {
  BANDS,
  ENDURANCE_LOAD_PER_MINUTE,
  type Intensity,
  loadOf,
  MOBILITY_FACTOR,
  STRENGTH_FACTOR,
} from './intensity'
import {
  type EnduranceWorkout,
  type GoalEventWorkout,
  type IntervalSet,
  type MobilityWorkout,
  type Reason,
  reason,
  type Step,
  type StrengthWorkout,
  type Workout,
} from './plan'
import {
  EASY_AIM_MINUTES,
  EASY_LEAST_MINUTES,
  EASY_MOST_MINUTES,
  GROWN_LONG_RUN_MOST_SHARE,
  LONG_LEAST_MINUTES,
  HARD_MOST_LOAD_SHARE,
  longShare,
  longMostMinutes,
  OTHER_LONG_FROM_MINUTES,
} from './rules'
import { longestRunBefore, mostRunMinutes, type RunOn } from './run-length'
import { hasTargets, targetsFor } from './targets'
import { TEMPLATES, type IntervalShape, type TemplateName } from './templates'

export interface WeekRequest {
  /** Monday first. */
  readonly days: readonly DayRule[]
  readonly anchorSport: EnduranceSport
  readonly shares: Readonly<Partial<Record<EnduranceSport, number>>>
  /** The anchor Goal Event, which sets how long a long session may grow. */
  readonly anchor: GoalEvent | null
  readonly longSessions: boolean
  readonly hardTemplates: readonly TemplateName[]
  /** Two Sports' turn at one threshold and one VO2max session, in place of `hardTemplates` where the Week has room for it. */
  readonly hardTurn?: readonly TemplateName[]
  /** The most minutes of work a VO2max run may hold, once the Week's running is known. */
  readonly vo2maxRunMost?: number
  readonly strength: TemplateName | null
  /** How many strength sessions the Week holds; two only when a Scenario asks for another, absent for one. */
  readonly strengthSessions?: number
  /** Whether the Athlete chose mobility; absent is not. */
  readonly mobility?: boolean
  readonly progress: number
  readonly target: number
  readonly ceiling: number
  readonly mostMinutes: number
  /** Whether the day before this Monday held a hard or long session or a Goal Event. */
  readonly keyDayBefore: boolean
  /** Whether the day before this Monday held strength, so no hard session comes on the Monday. */
  readonly strengthDayBefore: boolean
  /** Whether the next Monday may hold a hard session, so strength keeps off this Sunday where another day takes it. */
  readonly hardAfter: boolean
  /** In the Week of its Anchor's Goal Event, that day of the Week: the opener comes before it. */
  readonly eventDay: number | null
  /** A B race in this Week, which is its long effort: no long session comes before it. */
  readonly bRace: { readonly day: number; readonly goalEvent: string } | null
  readonly thresholds: readonly SportThresholds[]
  readonly strengthHistory: StrengthHistory
  /** Absent with none to honour. */
  readonly exercisePreferences?: ExercisePreferences
  readonly gymAccess?: boolean
  /** What every Workout of the Week trains towards: its Phase, its place there and its Anchor. */
  readonly purpose: Reason
  /** The share of the training level the Week's target is, after every limit, which sets how long its easy and long sessions are. */
  readonly share: number
  /** The runs of the 30 days before the Week, which how long its own may be grows from; absent limits none. */
  readonly runsBefore?: readonly RunOn[]
  /** What the long run aims for: as long as the Athlete runs already, or longer as it grows towards an A half marathon or marathon; absent aims for its usual share. */
  readonly longRunAim?: number
  /** What the long ride aims for, from the rides the Athlete does already; absent aims for its usual share. */
  readonly longRideAim?: number
  /** While time off leaves only some Sports: the most Training Load each Sport may hold, and the busiest Week it grows from; absent otherwise. */
  readonly sportMostLoad?: Readonly<
    Partial<
      Record<
        EnduranceSport,
        { readonly most: number; readonly busiest: number }
      >
    >
  >
}

export interface FilledWeek {
  /** Whether a run was held to 10% over the longest of the 30 days before it. */
  readonly runsCapped: boolean
  readonly workouts: readonly Workout[]
  /** Mobility left out, so it never moves the training level or the load limit of the Weeks after. */
  readonly trainingLoad: number
  readonly minutes: number
  readonly reasons: readonly Reason[]
}

const STEP_MINUTES = 5
const round5 = (minutes: number): number => Math.round(minutes / 5) * 5
const floor5 = (minutes: number): number => Math.floor(minutes / 5) * 5

const thresholdsOf = (
  request: WeekRequest,
  sport: EnduranceSport
): SportThresholds | undefined =>
  request.thresholds.find((each) => each.sport === sport)

const stepOf = (
  request: WeekRequest,
  sport: EnduranceSport,
  kind: Step['kind'],
  minutes: number,
  intensity: Intensity
): Step => ({
  kind,
  minutes,
  intensity,
  targets: targetsFor(sport, intensity, thresholdsOf(request, sport)),
})

const intensityOf = (step: Step): Reason =>
  reason('intensity', {
    intensity: step.intensity,
    ...(step.targets.zone === null
      ? {}
      : { zone: step.targets.zone.number, by: step.targets.zone.kind }),
  })

const noThreshold = (request: WeekRequest, sport: EnduranceSport): Reason[] =>
  hasTargets(targetsFor(sport, 'endurance', thresholdsOf(request, sport)))
    ? []
    : [reason('no-threshold', { sport })]

interface Form {
  repeats: number
  workMinutes: number
}

interface Draft {
  readonly day: number
  readonly kind: 'easy' | 'long' | 'hard' | 'strength'
  readonly sport: EnduranceSport | 'strength'
  readonly template: TemplateName
  minutes: number
  /** At this many minutes or fewer, the trim shortens the easy sessions before this long run: what it aims for as it grows, or all it has once the limit on one run holds it. */
  readonly keptAt?: number
  /** The minutes a run would have had without the limit on one run; absent when it asked for no more. */
  wished?: number
  /** A hard session's intervals. */
  readonly form: Form
  readonly reasons: Reason[]
}

// The most for a long session, or what the Athlete already rides when that is longer.
const longMostOf = (request: WeekRequest, sport: EnduranceSport): number =>
  Math.max(
    longMostMinutes(sport, request.anchor),
    (sport === 'running' ? request.longRunAim : request.longRideAim) ?? 0
  )

const NO_FORM: Form = { repeats: 0, workMinutes: 0 }

const shapeOf = (template: TemplateName): IntervalShape =>
  TEMPLATES[template].shape as IntervalShape

const intervalsOf = (
  shape: IntervalShape,
  progress: number,
  sportMinutes: number,
  mostWork = Infinity
): Form & { capped: boolean } => {
  const between = ([low, high]: readonly [number, number]) =>
    Math.round(low + (high - low) * progress)
  let repeats = between(shape.repeats)
  let workMinutes = between(shape.workMinutes)
  let capped = false
  if (shape.workShareCap !== null) {
    const most = Math.min(shape.workShareCap * sportMinutes, mostWork)
    while (repeats * workMinutes > most && repeats > shape.repeats[0]) {
      repeats -= 1
      capped = true
    }
    while (repeats * workMinutes > most && workMinutes > shape.workMinutes[0]) {
      workMinutes -= 1
      capped = true
    }
  }
  return { repeats, workMinutes, capped }
}

const hardMinutesOf = (template: TemplateName, form: Form): number => {
  const shape = shapeOf(template)
  return (
    shape.warmUpMinutes +
    shape.coolDownMinutes +
    form.repeats * form.workMinutes +
    (form.repeats - 1) * shape.recoveryMinutes
  )
}

const shortestOf = (template: TemplateName): Form => {
  const shape = shapeOf(template)
  return { repeats: shape.repeats[0], workMinutes: shape.workMinutes[0] }
}

/** One step shorter: a repeat less, or else a minute less of work; false at the template's shortest. */
const shorten = (draft: Draft): boolean => {
  const shortest = shortestOf(draft.template)
  if (draft.form.repeats > shortest.repeats) draft.form.repeats -= 1
  else if (draft.form.workMinutes > shortest.workMinutes)
    draft.form.workMinutes -= 1
  else return false
  draft.minutes = hardMinutesOf(draft.template, draft.form)
  return true
}

const workoutOf = (
  request: WeekRequest,
  draft: Draft,
  dayReasons: readonly Reason[]
): EnduranceWorkout | StrengthWorkout => {
  const date = dayOf(request.days[draft.day]?.n ?? 0)
  const template = TEMPLATES[draft.template]
  const shape = template.shape
  if (shape.kind === 'strength') {
    const preferred = withPreferences(
      exercisesFor(shape.exercises, request.strengthHistory),
      shape.minutes,
      {
        preferences: request.exercisePreferences,
        gymAccess: request.gymAccess ?? false,
        history: request.strengthHistory,
      }
    )
    return {
      kind: 'strength',
      date,
      sport: 'strength',
      template: draft.template,
      minutes: shape.minutes,
      trainingLoad: Math.round(loadOf(shape.minutes, STRENGTH_FACTOR)),
      exercises: preferred.exercises,
      reasons: [
        request.purpose,
        ...draft.reasons,
        ...dayReasons,
        ...preferred.reasons,
      ],
    }
  }
  if (shape.kind === 'mobility')
    throw new Error('Mobility is placed once the Week is filled')
  const sport = draft.sport as EnduranceSport
  const reasons = [request.purpose, ...draft.reasons, ...dayReasons]
  if (shape.kind === 'steady') {
    const main = stepOf(
      request,
      sport,
      'steady',
      draft.minutes,
      shape.intensity
    )
    const most = longMostOf(request, sport)
    reasons.push(
      intensityOf(main),
      reason('week-load', { share: request.share, target: request.target }),
      ...(draft.kind === 'long' && draft.minutes >= most
        ? [
            reason(
              'long-capped',
              // Only an Anchor in this Sport sets the cap; otherwise it is the most for any long session.
              request.anchor?.sport === sport
                ? { most, goalEvent: request.anchor.id }
                : { most }
            ),
          ]
        : []),
      ...noThreshold(request, sport)
    )
    return {
      kind: draft.kind as 'easy' | 'long',
      date,
      sport,
      template: draft.template,
      minutes: draft.minutes,
      trainingLoad: Math.round(
        loadOf(draft.minutes, BANDS[shape.intensity].factor)
      ),
      warmUp: null,
      main,
      coolDown: null,
      reasons,
    }
  }
  const { repeats, workMinutes } = draft.form
  const warmUp = stepOf(
    request,
    sport,
    'warm-up',
    shape.warmUpMinutes,
    'endurance'
  )
  const coolDown = stepOf(
    request,
    sport,
    'cool-down',
    shape.coolDownMinutes,
    'endurance'
  )
  const main: IntervalSet = {
    repeats,
    work: stepOf(request, sport, 'work', workMinutes, shape.work),
    recovery:
      shape.recoveryMinutes > 0 && repeats > 1
        ? stepOf(request, sport, 'recovery', shape.recoveryMinutes, 'recovery')
        : null,
  }
  reasons.push(
    intensityOf(main.work),
    reason('intervals-grow', {
      repeats,
      workMinutes,
      progress: Math.round(request.progress * 100) / 100,
    }),
    ...noThreshold(request, sport)
  )
  const minutes =
    shape.warmUpMinutes +
    shape.coolDownMinutes +
    repeats * workMinutes +
    (main.recovery === null ? 0 : (repeats - 1) * shape.recoveryMinutes)
  const trainingLoad = Math.round(
    loadOf(
      shape.warmUpMinutes + shape.coolDownMinutes,
      BANDS.endurance.factor
    ) +
      loadOf(repeats * workMinutes, BANDS[shape.work].factor) +
      (main.recovery === null
        ? 0
        : loadOf((repeats - 1) * shape.recoveryMinutes, BANDS.recovery.factor))
  )
  return {
    kind: 'hard',
    date,
    sport,
    template: draft.template,
    minutes,
    trainingLoad,
    warmUp,
    main,
    coolDown,
    reasons,
  }
}

/**
 * A day for each hard session, most important first, or null where none fits.
 * Hard days stay at least a day apart, across Sports and from the Week before,
 * never on the day after a long session, and as far from long sessions as the days allow.
 */
export const hardDaysOf = (
  options: readonly (readonly number[])[],
  longDays: readonly number[],
  keyDayBefore: boolean,
  doubleDays: readonly number[] = []
): (number | null)[] => {
  let best: (number | null)[] = options.map(() => null)
  let bestRank: number[] = [-1]
  const visit = (picked: (number | null)[]) => {
    const i = picked.length
    if (i === options.length) {
      const days = picked.filter((day) => day !== null)
      const besideLong = days.filter((day) =>
        longDays.some((long) => long - day === 1)
      ).length
      const sorted = days.toSorted((a, b) => a - b)
      const gaps = sorted.slice(1).map((day, j) => day - (sorted[j] ?? 0))
      const onDouble = days.filter((day) => doubleDays.includes(day)).length
      // More sessions first, then the most important ones, then the best spread.
      const rank = [
        days.length,
        ...picked.map((day) => (day === null ? 0 : 1)),
        -10 * besideLong +
          3 * onDouble +
          (gaps.length > 0 ? Math.min(...gaps) : 0),
      ]
      const better = rank.findIndex((each, j) => each !== bestRank[j])
      if (better !== -1 && (rank[better] ?? 0) > (bestRank[better] ?? -1)) {
        best = picked
        bestRank = rank
      }
      return
    }
    for (const day of options[i] ?? []) {
      const clear =
        !(keyDayBefore && day === 0) &&
        !longDays.includes(day - 1) &&
        picked.every((other) => other === null || Math.abs(other - day) >= 2)
      if (clear) visit([...picked, day])
    }
    visit([...picked, null])
  }
  visit([])
  return best
}

const LONG_PREFERENCE: Readonly<Record<EnduranceSport, readonly number[]>> = {
  running: [6, 5, 4, 3, 2, 1, 0],
  cycling: [5, 6, 4, 3, 2, 1, 0],
}

/** Spreads easy sessions out: each goes on the free day furthest from the busy ones. */
const spreadOrder = (
  free: readonly number[],
  busy: readonly number[]
): number[] => {
  const order: number[] = []
  const taken = [...busy]
  const left = [...free]
  while (left.length > 0) {
    let pick = 0
    let pickDistance = -1
    left.forEach((day, i) => {
      const distance =
        taken.length === 0
          ? 7
          : Math.min(...taken.map((t) => Math.abs(t - day)))
      if (distance > pickDistance) {
        pick = i
        pickDistance = distance
      }
    })
    const [day] = left.splice(pick, 1)
    if (day === undefined) break
    order.push(day)
    taken.push(day)
  }
  return order
}

/** The share of the Week's load strength before a long session must keep, as the owner chose. */
const FALLBACK_LEAST_LOAD_SHARE = 0.95

const count = (week: FilledWeek, kind: Workout['kind']) =>
  week.workouts.filter((w) => w.kind === kind).length

const hasStrength = (week: FilledWeek) => count(week, 'strength') > 0

// A race is riding or running too, so a race Week keeps its strength.
const hasEndurance = (week: FilledWeek) =>
  count(week, 'easy') +
    count(week, 'long') +
    count(week, 'hard') +
    count(week, 'goal-event') >
  0

/** What strength may cost a Week: no long or hard session, and at most 5% of its load. */
const costsNothing = (week: FilledWeek, without: FilledWeek): boolean =>
  count(week, 'long') >= count(without, 'long') &&
  count(week, 'hard') >= count(without, 'hard') &&
  week.trainingLoad >= FALLBACK_LEAST_LOAD_SHARE * without.trainingLoad

/** The minutes of VO2max work a Week's running holds, and the most it may. */
const vo2maxRun = ({ workouts }: FilledWeek) => {
  const runs = workouts.filter((w) => w.sport === 'running')
  const work = runs.flatMap((w) =>
    w.kind === 'hard' && w.template === 'vo2max-run' && 'repeats' in w.main
      ? [w.main.repeats * w.main.work.minutes]
      : []
  )
  const minutes = runs.reduce(
    (sum, w) => sum + (w.kind === 'goal-event' ? 0 : w.minutes),
    0
  )
  return {
    work: work[0] ?? 0,
    most: (shapeOf('vo2max-run').workShareCap ?? 1) * minutes,
  }
}

/**
 * Strength goes on a day the hard-share cap freed only when that costs the Week
 * nothing, and never takes the only time a Week has for riding or running.
 * A VO2max session cannot get as short as a threshold one, so a turn that
 * would leave the Week without a hard session, a long one or strength, or
 * hold more VO2max running than its share, gives way to threshold work in
 * both Sports.
 */
export const fillWeek = ({ hardTurn, ...request }: WeekRequest): FilledWeek => {
  const week = withMobility(
    request,
    withOneSession(request, chosenFill(request))
  )
  if (hardTurn === undefined) return week
  const turn = { ...request, hardTemplates: hardTurn }
  let turned = fillWeek(turn)
  // The session was sized before the Week's running was known, so it gets shorter to fit what the Week holds.
  if (vo2maxRun(turned).work > vo2maxRun(turned).most)
    turned = fillWeek({ ...turn, vo2maxRunMost: vo2maxRun(turned).most })
  return vo2maxRun(turned).work <= vo2maxRun(turned).most &&
    count(turned, 'hard') === hardTurn.length &&
    count(turned, 'long') >= count(week, 'long') &&
    count(turned, 'strength') >= count(week, 'strength')
    ? turned
    : week
}

const MOBILITY_SESSIONS = 2

/**
 * Mobility goes last into the minutes the Week left, on a rest day or after
 * an easy session, two a Week apart where they fit, so it never takes time
 * from riding, running or strength; a Week with no room has none and says so.
 */
const withMobility = (request: WeekRequest, week: FilledWeek): FilledWeek => {
  if (request.mobility !== true) return week
  const { days } = request
  const on = (i: number) =>
    week.workouts.filter((w) => w.date === dayOf(days[i]?.n ?? 0))
  const minutesOn = (i: number) =>
    on(i).reduce(
      (sum, w) => (w.kind === 'goal-event' ? sum : sum + w.minutes),
      0
    )
  const candidates = days.flatMap((rule, i) => {
    if (!rule.mobility) return []
    const held = on(i)
    if (held.length === 0) return [{ day: i, after: 'rest' }]
    return held.every((w) => w.kind === 'easy')
      ? [{ day: i, after: 'easy' }]
      : []
  })
  let left = request.mostMinutes - week.minutes
  const placed: MobilityWorkout[] = []
  const taken: number[] = []
  for (let session = 0; session < MOBILITY_SESSIONS; session++) {
    const near = (day: number) =>
      taken.some((each) => Math.abs(each - day) <= 1)
    const ordered = candidates
      .filter(({ day }) => !taken.includes(day))
      .toSorted(
        (a, b) =>
          Number(near(a.day)) - Number(near(b.day)) ||
          Number(a.after === 'easy') - Number(b.after === 'easy') ||
          a.day - b.day
      )
    const pick = ordered.flatMap(({ day, after }) => {
      const room = Math.min(
        left,
        (days[day]?.mostMinutes ?? Infinity) - minutesOn(day)
      )
      const template = (['mobility', 'mobility-short'] as const).find(
        (name) => TEMPLATES[name].shape.minutes <= room
      )
      return template === undefined ? [] : [{ day, after, template }]
    })[0]
    if (pick === undefined) break
    const { minutes, exercises } = TEMPLATES[pick.template].shape
    const rule = days[pick.day]
    placed.push({
      kind: 'mobility',
      date: dayOf(rule?.n ?? 0),
      sport: 'mobility',
      template: pick.template,
      minutes,
      trainingLoad: Math.round(loadOf(minutes, MOBILITY_FACTOR)),
      exercises: exercisesFor(exercises, []),
      reasons: [
        request.purpose,
        reason('mobility-session', { after: pick.after }),
        reason('preferred-day', { weekday: WEEKDAYS[pick.day] ?? 'monday' }),
        ...(rule?.reasons ?? []),
      ],
    })
    left -= minutes
    taken.push(pick.day)
  }
  if (placed.length === 0)
    return days.every((rule) => !rule.preferred || rule.off)
      ? week
      : {
          ...week,
          reasons: [
            ...week.reasons,
            reason('mobility-no-room', {
              limit: candidates.length === 0 ? 'days' : 'hours',
            }),
          ],
        }
  return {
    ...week,
    // A stable sort keeps each after the session it follows on its day.
    workouts: [...week.workouts, ...placed].toSorted((a, b) =>
      byText(a.date, b.date)
    ),
    minutes: placed.reduce((sum, w) => sum + w.minutes, week.minutes),
  }
}

/**
 * A Week left with no Workout, though a day could take one, keeps one easy
 * session of the least minutes, on the day the anchor's long session would
 * go, when the load limit and the Athlete's hours allow it; otherwise it says
 * which of them, or the days themselves, leave no room. A Week whose target is under one session, or
 * whose trim took every session out, would otherwise hold nothing and say
 * nothing, and the Athlete would lose a week of training without a word.
 */
const withOneSession = (request: WeekRequest, week: FilledWeek): FilledWeek => {
  if (week.workouts.length > 0) return week
  const sports = (Object.keys(request.shares) as EnduranceSport[])
    .filter((sport) => (request.shares[sport] ?? 0) > 0)
    .toSorted(
      (a, b) =>
        Number(b === request.anchorSport) - Number(a === request.anchorSport)
    )
  const fits = (rule: DayRule | undefined, sport: EnduranceSport) =>
    rule !== undefined &&
    rule.slots > 0 &&
    !rule.off &&
    rule.sports.includes(sport) &&
    (rule.mostMinutes ?? Infinity) >= EASY_LEAST_MINUTES
  const place = sports.flatMap((sport) =>
    LONG_PREFERENCE[sport]
      .filter((day) => fits(request.days[day], sport))
      .map((day) => ({ day, sport }))
  )[0]
  if (place === undefined)
    // A day the Athlete trains that can take none of their sessions, such as one kept free after a race, says so too.
    return request.days.some(
      (rule) => rule.preferred && rule.started && !rule.off
    )
      ? {
          ...week,
          reasons: [
            ...week.reasons,
            reason('no-session-fits', { limit: 'days' }),
          ],
        }
      : week
  const draft: Draft = {
    day: place.day,
    kind: 'easy',
    sport: place.sport,
    template: place.sport === 'running' ? 'easy-run' : 'endurance-ride',
    minutes: EASY_LEAST_MINUTES,
    form: NO_FORM,
    reasons: [reason('easy-session')],
  }
  const built = workoutOf(request, draft, [
    ...placeOf(request, draft, [draft]),
    ...(request.days[place.day]?.reasons ?? []),
  ])
  const limit =
    built.trainingLoad > request.ceiling
      ? 'load'
      : built.minutes > request.mostMinutes
        ? 'hours'
        : null
  if (limit !== null)
    return {
      ...week,
      reasons: [...week.reasons, reason('no-session-fits', { limit })],
    }
  const workout = {
    ...built,
    // Its length is the least a session has, not the Week's share of its target.
    reasons: built.reasons.map((each) =>
      each.code === 'week-load'
        ? reason('shortest-session', { minutes: EASY_LEAST_MINUTES })
        : each
    ),
  }
  return {
    runsCapped: week.runsCapped,
    workouts: [workout],
    trainingLoad: workout.trainingLoad,
    minutes: workout.minutes,
    // A reason that counted the Week as trimmed to nothing now counts this session.
    reasons: week.reasons.map((each) =>
      each.code === 'trimmed-to-ceiling'
        ? reason(each.code, { ...each.params, to: workout.trainingLoad })
        : each.code === 'trimmed-to-availability'
          ? reason(each.code, { ...each.params, to: workout.minutes })
          : each.code === 'long-too-short' &&
              each.params.sport === workout.sport
            ? reason(each.code, { ...each.params, minutes: workout.minutes })
            : each
    ),
  }
}

const chosenFill = (request: WeekRequest): FilledWeek => {
  const week = withStrength(request)
  // Strength the trim took out with the riding and running took their time as much as strength that stayed.
  if (request.strength === null || hasEndurance(week)) return week
  // A second session, which only a Scenario asks for, gives way before the first.
  if ((request.strengthSessions ?? 1) > 1)
    return chosenFill({ ...request, strengthSessions: 1 })
  // A Week that holds no riding or running even without strength keeps it, as the owner chose: strength alone beats nothing.
  const without = withStrength({ ...request, strength: null })
  if (!hasEndurance(without)) return week
  return {
    ...without,
    reasons: [...without.reasons, reason('strength-made-way')],
  }
}

/**
 * Placed before the hard-share cap, strength can find no day and see the cap
 * free one; placed after it, it can cost the Week the easy time that day would
 * have held. Over 10,000 random seasons in issue #249, looking after the cap
 * too gave 2,902 more Weeks strength than looking before it alone, and against
 * engine 1.20.0 cost 2,132 easy, 51 long and 43 hard sessions. The rule keeps
 * long and hard sessions in the Week strength joins, so those are in other
 * Weeks, whose target moved or whose Monday followed the only day strength had.
 */
export const withStrength = (request: WeekRequest): FilledWeek => {
  const before = inOrder(request, false)
  if (request.strength === null) return before
  const sunday = dayOf(request.days[6]?.n ?? 0)
  const beforeHard = (week: FilledWeek) =>
    request.hardAfter &&
    week.workouts.some((w) => w.kind === 'strength' && w.date === sunday)
  if (hasStrength(before) && !beforeHard(before)) return before
  const after = inOrder(request, true)
  // Sunday was the only day before the cap, but a day it freed spares the next Monday's hard session.
  if (hasStrength(before))
    return hasStrength(after) &&
      !beforeHard(after) &&
      costsNothing(after, before)
      ? after
      : before
  if (!hasStrength(after) || costsNothing(after, before)) return after
  // A day after the cap was there, and kept it through the trim, but it cost too much; time off or a race stays the first cause.
  return {
    ...before,
    reasons: before.reasons.map((each) =>
      each.code === 'strength-no-room' || each.code === 'strength-trimmed'
        ? reason('strength-turned-back')
        : each
    ),
  }
}

/** Strength before a long session only when nothing else lets it in, and only when it costs the Week nothing. */
const inOrder = (request: WeekRequest, capFirst: boolean): FilledWeek => {
  const { noRoom, ...without } = fillLongs(request, false, capFirst)
  if (!noRoom) return without
  const { noRoom: _, ...withFallback } = fillLongs(request, true, capFirst)
  return costsNothing(withFallback, without) ? withFallback : without
}

/** A Week whose long sessions turned out too short is filled again without them, so an empty long day keeps no other session away. */
const fillLongs = (
  request: WeekRequest,
  fallback: boolean,
  capFirst: boolean
): FilledWeek & { readonly noRoom: boolean } => {
  let noLong = new Set<EnduranceSport>()
  const tooShort: Reason[] = []
  for (;;) {
    // A long session dropped in pass 1 stays dropped on purpose, even if the refill would give it room, so the loop always ends.
    const { droppedLong, ...week } = fillWithout(
      request,
      noLong,
      fallback,
      capFirst
    )
    tooShort.push(...droppedLong)
    if (droppedLong.length === 0) {
      const easyOf = (sport: string | number | undefined) =>
        week.workouts.reduce(
          (sum, w) =>
            w.kind === 'easy' && w.sport === sport ? sum + w.minutes : sum,
          0
        )
      return {
        ...week,
        reasons: [
          ...week.reasons,
          // The time left for it is the easy time the Week holds once refilled and trimmed.
          ...tooShort.flatMap(({ params }) => {
            const minutes = easyOf(params.sport)
            // A refill whose hard and strength sessions changed can hold that much easy time after all, and the reason would then be false.
            return minutes < Number(params.least)
              ? [reason('long-too-short', { ...params, minutes })]
              : []
          }),
        ],
      }
    }
    noLong = new Set([
      ...noLong,
      ...droppedLong.map(({ params }) => params.sport as EnduranceSport),
    ])
  }
}

const fillWithout = (
  request: WeekRequest,
  noLong: ReadonlySet<EnduranceSport>,
  fallback: boolean,
  capFirst: boolean
): FilledWeek & {
  readonly droppedLong: readonly Reason[]
  /** Strength found no day when it was placed, before the trim. */
  readonly noRoom: boolean
} => {
  const { days, shares, anchorSport } = request
  const reasons: Reason[] = []
  const droppedLong: Reason[] = []
  const sports = (Object.keys(shares) as EnduranceSport[]).filter(
    (sport) =>
      (shares[sport] ?? 0) > 0 &&
      days.some((d) => d.slots > 0 && d.sports.includes(sport))
  )
  const usedSlots = days.map(() => 0)
  // The runs so far: those before the Week, then each of its own once it has its length.
  let runs = [...(request.runsBefore ?? [])]
  const mostOn = (sport: EnduranceSport, day: number): number =>
    sport === 'running' && request.runsBefore !== undefined
      ? mostRunMinutes(longestRunBefore(runs, days[day]?.n ?? 0))
      : Infinity
  // A Week that eases never holds the longest run yet.
  const eases = !['loading', 'peak'].includes(
    String(request.purpose.params.weekKind)
  )
  const longestLong = (sport: EnduranceSport, day: number): number =>
    sport === 'running' && request.runsBefore !== undefined && eases
      ? Math.min(
          longMostMinutes(sport, request.anchor),
          Math.max(
            LONG_LEAST_MINUTES[sport],
            floor5(longestRunBefore(runs, days[day]?.n ?? 0))
          )
        )
      : longMostOf(request, sport)
  const ran = (sport: Draft['sport'], day: number, minutes: number) => {
    if (sport === 'running') runs.push({ n: days[day]?.n ?? 0, minutes })
  }
  const estimate = Math.min(
    request.target / ENDURANCE_LOAD_PER_MINUTE,
    request.mostMinutes
  )
  const shareOf = (sport: EnduranceSport): number => {
    const total = sports.reduce((sum, each) => sum + (shares[each] ?? 0), 0)
    return total === 0 ? 0 : (shares[sport] ?? 0) / total
  }

  // Long sessions first, on the weekend where the Athlete has it.
  const longDaysFrom = (first: number): Map<number, EnduranceSport> => {
    const found = new Map<number, EnduranceSport>()
    if (!request.longSessions) return found
    for (const sport of sports.toSorted(
      (a, b) => Number(b === anchorSport) - Number(a === anchorSport)
    )) {
      if (
        noLong.has(sport) ||
        (sport !== anchorSport &&
          estimate * shareOf(sport) < OTHER_LONG_FROM_MINUTES)
      )
        continue
      const day = LONG_PREFERENCE[sport].find((i) => {
        const rule = days[i]
        return (
          i >= first &&
          rule !== undefined &&
          rule.slots > 0 &&
          rule.long &&
          rule.sports.includes(sport) &&
          !found.has(i)
        )
      })
      if (day !== undefined) found.set(day, sport)
    }
    return found
  }
  const longDays = longDaysFrom(
    request.bRace === null ? 0 : request.bRace.day + 1
  )
  if (
    request.bRace !== null &&
    [...longDaysFrom(0).keys()].some((day) => !longDays.has(day))
  )
    reasons.push(
      reason('no-long-before-b-race', { goalEvent: request.bRace.goalEvent })
    )
  for (const day of longDays.keys()) usedSlots[day] = (usedSlots[day] ?? 0) + 1

  // Hard sessions, kept apart, each on a day that allows its Sport; in the Goal Event's Week, the opener comes before it.
  const hardTemplates = request.hardTemplates.filter((name) =>
    sports.includes(TEMPLATES[name].sport as EnduranceSport)
  )
  const picks = hardDaysOf(
    hardTemplates.map((name) =>
      days.flatMap((rule, i) =>
        rule.slots > 0 &&
        rule.hard &&
        !longDays.has(i) &&
        rule.sports.includes(TEMPLATES[name].sport as EnduranceSport) &&
        (request.eventDay === null || i < request.eventDay)
          ? [i]
          : []
      )
    ),
    [...longDays.keys()],
    // Strength the day before blunts a hard session as much as a hard day does.
    request.keyDayBefore || request.strengthDayBefore,
    // A hard day with room for a second session keeps strength on a day that is already hard.
    request.strength === null
      ? []
      : days.flatMap((rule, i) => (rule.slots >= 2 && rule.strength ? [i] : []))
  )
  const drafts: Draft[] = []
  picks.forEach((day, i) => {
    const template = hardTemplates[i]
    if (day === null || template === undefined) return
    drafts.push({
      day,
      kind: 'hard',
      sport: TEMPLATES[template].sport as EnduranceSport,
      template,
      minutes: 0,
      form: NO_FORM,
      reasons: [],
    })
    usedSlots[day] = (usedSlots[day] ?? 0) + 1
  })
  const hardDays = drafts.map((draft) => draft.day)
  if (hardDays.length < request.hardTemplates.length)
    reasons.push(
      reason('hard-sessions-reduced', {
        wanted: request.hardTemplates.length,
        planned: hardDays.length,
      })
    )

  // Strength on a hard day's second session, or else away from the days that matter.
  let noRoom = false
  const placeStrength = (template: TemplateName) => {
    // Only the hard sessions still in the Week, so after the cap a day it freed counts as free.
    const hardNow = drafts.flatMap((d) => (d.kind === 'hard' ? [d.day] : []))
    const strengthDays: number[] = []
    // A second session, which only a Scenario asks for, keeps a day between it and the first.
    const nearStrength = (i: number) =>
      strengthDays.some((day) => Math.abs(day - i) <= 1)
    for (
      let session = 0;
      session < (request.strengthSessions ?? 1);
      session++
    ) {
      const hardDouble = hardNow.find((day) => {
        const rule = days[day]
        return (
          rule !== undefined &&
          rule.slots >= 2 &&
          rule.strength &&
          !nearStrength(day)
        )
      })
      const hardOrEventDays = [
        ...hardNow,
        ...days.flatMap((rule, i) => (rule.events.length > 0 ? [i] : [])),
      ]
      // The calendar keeps strength off the day before a race in the next Week too; before a Monday that may be hard, Sunday is the last easy day strength takes, as hard sessions come first.
      const keyDays = new Set([...hardOrEventDays, ...longDays.keys()])
      const easyDayWhere = (dayAfterAllowed: (i: number) => boolean) =>
        days
          .map((rule, i) => ({ rule, i }))
          .filter(
            ({ rule, i }) =>
              rule.slots - (usedSlots[i] ?? 0) > 0 &&
              rule.strength &&
              !keyDays.has(i) &&
              !nearStrength(i) &&
              dayAfterAllowed(i + 1)
          )
          .toSorted((a, b) => b.rule.slots - a.rule.slots || a.i - b.i)[0]?.i
      const notBeforeHard = (next: number) => !(request.hardAfter && next === 7)
      const easyDay =
        easyDayWhere((next) => !keyDays.has(next) && notBeforeHard(next)) ??
        easyDayWhere((next) => !keyDays.has(next))
      // Rønnestad and Mujika protect the hard sessions; keeping off the day before a long one is only our caution, so it gives way before strength does.
      const beforeLong =
        fallback && hardDouble === undefined && easyDay === undefined
          ? (easyDayWhere(
              (next) => !hardOrEventDays.includes(next) && notBeforeHard(next)
            ) ?? easyDayWhere((next) => !hardOrEventDays.includes(next)))
          : undefined
      const day = hardDouble ?? easyDay ?? beforeLong
      if (day === undefined) {
        noRoom = session === 0
        break
      }
      drafts.push({
        day,
        kind: 'strength',
        sport: 'strength',
        template,
        minutes: 0,
        form: NO_FORM,
        reasons: [
          hardDouble !== undefined
            ? reason('strength-on-hard-day')
            : easyDay !== undefined
              ? reason('strength-away-from-key-days')
              : reason('strength-before-long-session'),
        ],
      })
      usedSlots[day] = (usedSlots[day] ?? 0) + 1
      strengthDays.push(day)
    }
  }
  if (!capFirst && request.strength !== null) placeStrength(request.strength)

  // Minutes: the hard and strength sessions are set; the rest of the target is easy riding and running.
  const sportMinutesEstimate = Object.fromEntries(
    sports.map((sport) => [sport, estimate * shareOf(sport)])
  ) as Partial<Record<EnduranceSport, number>>
  const hardDrafts = () => drafts.filter((d) => d.kind === 'hard')
  for (const [i, draft] of hardDrafts().entries()) {
    const shape = shapeOf(draft.template)
    const { capped, ...form } = intervalsOf(
      shape,
      request.progress,
      sportMinutesEstimate[draft.sport as EnduranceSport] ?? 0,
      draft.template === 'vo2max-run' ? request.vo2maxRunMost : undefined
    )
    drafts[drafts.indexOf(draft)] = {
      ...draft,
      form,
      minutes: hardMinutesOf(draft.template, form),
      reasons: [
        request.eventDay === null
          ? reason('hard-session', { number: i + 1, of: hardDays.length })
          : reason('opener', {
              goalEvent: request.anchor?.id ?? '',
              days: request.eventDay - draft.day,
            }),
        ...(capped
          ? [reason('work-capped', { share: shape.workShareCap ?? 0 })]
          : []),
      ],
    }
  }
  // A hard run keeps to the limit on one run by getting shorter, and stays at its shortest rather than being dropped.
  for (const draft of hardDrafts().toSorted((a, b) => a.day - b.day)) {
    const most = mostOn(draft.sport as EnduranceSport, draft.day)
    const wished = draft.minutes
    while (draft.minutes > most && shorten(draft)) draft.wished = wished
    ran(draft.sport, draft.day, draft.minutes)
  }
  // Most of a Week stays easy: hard sessions hold at most their share of the target, shortened last first, and dropped only if even their shortest form does not fit.
  const mostHardLoad = HARD_MOST_LOAD_SHARE * request.target
  const loadOfDraft = (draft: Draft) =>
    workoutOf(request, draft, []).trainingLoad
  const hardLoad = () =>
    hardDrafts().reduce((sum, draft) => sum + loadOfDraft(draft), 0)
  const shortestLoad = () =>
    hardDrafts().reduce((sum, draft) => {
      const form = shortestOf(draft.template)
      return (
        sum +
        loadOfDraft({
          ...draft,
          form,
          minutes: hardMinutesOf(draft.template, form),
        })
      )
    }, 0)
  const plannedHard = hardDrafts().length
  while (hardDrafts().length > 0 && shortestLoad() > mostHardLoad) {
    const last = hardDrafts().at(-1) as Draft
    drafts.splice(drafts.indexOf(last), 1)
    usedSlots[last.day] = (usedSlots[last.day] ?? 0) - 1
  }
  if (hardDrafts().length < plannedHard)
    reasons.push(
      reason('hard-share-capped', {
        wanted: plannedHard,
        planned: hardDrafts().length,
        mostShare: HARD_MOST_LOAD_SHARE,
      })
    )
  const shortened = new Set<Draft>()
  while (hardLoad() > mostHardLoad) {
    const longer = hardDrafts().findLast((draft) => shorten(draft))
    if (longer === undefined) break
    shortened.add(longer)
  }
  for (const draft of shortened)
    draft.reasons.push(
      reason('hard-shortened', { mostShare: HARD_MOST_LOAD_SHARE })
    )
  // The cap can have shortened or dropped a hard run that later ones would have grown from.
  runs = [...(request.runsBefore ?? [])]
  for (const { sport, day, minutes } of hardDrafts()) ran(sport, day, minutes)
  if (capFirst && request.strength !== null) placeStrength(request.strength)
  let fixedMinutes = 0
  let fixedLoad = 0
  const hardBySport: Partial<Record<EnduranceSport, number>> = {}
  for (const draft of drafts) {
    if (draft.kind === 'hard') {
      const sport = draft.sport as EnduranceSport
      hardBySport[sport] = (hardBySport[sport] ?? 0) + draft.minutes
    }
    const built = workoutOf(request, draft, [])
    fixedMinutes += built.minutes
    fixedLoad += built.trainingLoad
  }
  const hardMinutes = Object.values(hardBySport).reduce(
    (a, b) => a + (b ?? 0),
    0
  )
  const flexMinutes = Math.max(
    0,
    Math.min(
      (request.target - fixedLoad) / ENDURANCE_LOAD_PER_MINUTE,
      request.mostMinutes - fixedMinutes
    )
  )
  const enduranceMinutes = hardMinutes + flexMinutes
  const flexBySport = Object.fromEntries(
    sports.map((sport) => [
      sport,
      Math.max(
        0,
        enduranceMinutes * shareOf(sport) - (hardBySport[sport] ?? 0)
      ),
    ])
  ) as Record<EnduranceSport, number>
  const flexTotal = sports.reduce((sum, sport) => sum + flexBySport[sport], 0)
  for (const sport of sports)
    flexBySport[sport] =
      flexTotal === 0 ? 0 : (flexBySport[sport] * flexMinutes) / flexTotal
  // A Sport that time off leaves the Week grows only so fast: its easy minutes stop at its limit, so its long and hard sessions keep their shape and the missing Sport's load is dropped rather than piled onto it.
  const sportCapped: Partial<Record<EnduranceSport, number>> = {}
  for (const sport of sports) {
    const cap = request.sportMostLoad?.[sport]
    if (cap === undefined) continue
    const hard = hardDrafts()
      .filter((draft) => draft.sport === sport)
      .reduce((sum, draft) => sum + loadOfDraft(draft), 0)
    const room = Math.max(0, (cap.most - hard) / ENDURANCE_LOAD_PER_MINUTE)
    if (flexBySport[sport] <= room) continue
    sportCapped[sport] = Math.round(
      hard + flexBySport[sport] * ENDURANCE_LOAD_PER_MINUTE
    )
    flexBySport[sport] = room
  }

  const sessionsFor = (sport: EnduranceSport, minutes: number): number =>
    minutes < EASY_LEAST_MINUTES
      ? 0
      : Math.max(
          1,
          Math.round(minutes / EASY_AIM_MINUTES[sport]),
          Math.ceil(minutes / EASY_MOST_MINUTES[sport])
        )
  const easyBySport: Partial<Record<EnduranceSport, number>> = {}
  const easyWithoutGrowth: Partial<Record<EnduranceSport, number>> = {}
  for (const sport of sports) {
    const longDay = [...longDays].find(([, each]) => each === sport)?.[0]
    let easy = flexBySport[sport]
    if (longDay !== undefined) {
      const usual = Math.min(
        easy,
        longestLong(sport, longDay),
        Math.max(
          LONG_LEAST_MINUTES[sport],
          longShare(sport, enduranceMinutes * shareOf(sport)) *
            enduranceMinutes *
            shareOf(sport)
        )
      )
      const ofSport = (hardBySport[sport] ?? 0) + easy
      const aim =
        (sport === 'running' ? request.longRunAim : request.longRideAim) ?? 0
      // It grows on the Week's easy runs, down to the shortest each, and never past its share of the Week's running.
      const easyDays = days.filter(
        (rule, i) =>
          i !== longDay &&
          rule.slots > (usedSlots[i] ?? 0) &&
          rule.sports.includes(sport)
      ).length
      // Riding loads the legs far less than running, so the long ride may take the time of every easy ride.
      const grown = floor5(
        sport === 'running'
          ? Math.min(
              aim,
              GROWN_LONG_RUN_MOST_SHARE * ofSport,
              easy -
                EASY_LEAST_MINUTES *
                  Math.min(sessionsFor(sport, easy - usual), easyDays)
            )
          : Math.min(aim, easy)
      )
      const wished = Math.max(usual, grown)
      const minutes = Math.min(wished, mostOn(sport, longDay))
      if (
        round5(minutes) >= LONG_LEAST_MINUTES[sport] &&
        mostOn(sport, longDay) >= LONG_LEAST_MINUTES[sport]
      ) {
        drafts.push({
          day: longDay,
          kind: 'long',
          sport,
          template: sport === 'running' ? 'long-run' : 'long-ride',
          minutes: round5(minutes),
          ...(round5(wished) > round5(minutes) ? { wished } : {}),
          keptAt: wished > minutes ? round5(minutes) : aim,
          form: NO_FORM,
          reasons: [
            reason('long-session', {
              share:
                grown > usual
                  ? Math.round((100 * grown) / ofSport) / 100
                  : longShare(sport, enduranceMinutes * shareOf(sport)),
            }),
          ],
        })
        easy -= minutes
        if (grown > usual && sport === 'running')
          easyWithoutGrowth[sport] = flexBySport[sport] - usual
      } else
        droppedLong.push(
          reason('long-too-short', {
            sport,
            minutes: round5(minutes),
            least: LONG_LEAST_MINUTES[sport],
          })
        )
    }
    easyBySport[sport] = easy
  }

  // A Sport left with too few easy minutes for a session gives them to the other, or the Week falls short and holds the next ones down. Not while time off leaves a Sport out, whose load is dropped.
  if (request.sportMostLoad === undefined)
    for (const sport of sports) {
      const few = easyBySport[sport] ?? 0
      const other = sports.find(
        (each) =>
          each !== sport && (easyBySport[each] ?? 0) >= EASY_LEAST_MINUTES
      )
      if (
        few >= EASY_LEAST_MINUTES ||
        other === undefined ||
        easyWithoutGrowth[sport] !== undefined
      )
        continue
      easyBySport[other] = (easyBySport[other] ?? 0) + few
      easyBySport[sport] = 0
    }

  // Easy sessions on the free days, spread out, then on the second half of double days.
  const busy = days.flatMap((rule, i) =>
    (usedSlots[i] ?? 0) > 0 || rule.events.length > 0 ? [i] : []
  )
  const freeFirst = days.flatMap((rule, i) =>
    rule.slots > 0 && (usedSlots[i] ?? 0) === 0 ? [i] : []
  )
  const freeSecond = days.flatMap((rule, i) => {
    const left = rule.slots - Math.max(usedSlots[i] ?? 0, 1)
    return left > 0 ? [i] : []
  })
  const slots = [...spreadOrder(freeFirst, busy), ...freeSecond]
  const sessionsLeft = Object.fromEntries(
    sports.map((sport) => {
      const minutes = easyBySport[sport] ?? 0
      return [
        sport,
        Math.max(
          sessionsFor(sport, minutes),
          // A long run that grew makes the easy runs shorter, and never takes one away.
          sessionsFor(sport, easyWithoutGrowth[sport] ?? 0)
        ),
      ]
    })
  ) as Record<EnduranceSport, number>
  // Shared out as if the long run had not grown, so no ride takes a day an easy run had.
  const nominalLeft = { ...easyBySport, ...easyWithoutGrowth } as Record<
    EnduranceSport,
    number
  >
  const placed: { day: number; sport: EnduranceSport }[] = []
  for (const day of slots) {
    const rule = days[day]
    if (rule === undefined) continue
    const sport = sports
      .filter(
        (each) =>
          rule.sports.includes(each) &&
          sessionsLeft[each] > 0 &&
          // Never two easy or long sessions of one Sport on a day: one gets longer instead. A hard one beside an easy one is another session.
          !placed.some((other) => other.day === day && other.sport === each) &&
          longDays.get(day) !== each
      )
      .toSorted(
        (a, b) =>
          nominalLeft[b] / sessionsLeft[b] - nominalLeft[a] / sessionsLeft[a] ||
          Number(b === anchorSport) - Number(a === anchorSport)
      )[0]
    if (sport === undefined) continue
    nominalLeft[sport] -= nominalLeft[sport] / sessionsLeft[sport]
    sessionsLeft[sport] -= 1
    placed.push({ day, sport })
  }
  for (const sport of sports) {
    const mine = placed
      .filter((each) => each.sport === sport)
      .toSorted((a, b) => a.day - b.day)
    const per = (easyBySport[sport] ?? 0) / Math.max(1, mine.length)
    let left = easyBySport[sport] ?? 0
    const long = drafts.find((d) => d.kind === 'long' && d.sport === sport)
    for (const { day } of mine) {
      const wished = Math.max(
        EASY_LEAST_MINUTES,
        Math.min(
          round5(per),
          EASY_MOST_MINUTES[sport],
          days[day]?.mostMinutes ?? Infinity
        )
      )
      const minutes = Math.min(
        wished,
        mostOn(sport, day),
        // What a long run held shorter gives up never makes an easy run the longer one.
        long?.wished === undefined ? Infinity : long.minutes
      )
      ran(sport, day, minutes)
      left -= minutes
      drafts.push({
        day,
        kind: 'easy',
        sport,
        template: sport === 'running' ? 'easy-run' : 'endurance-ride',
        minutes,
        ...(wished > mostOn(sport, day) ? { wished } : {}),
        form: NO_FORM,
        reasons: [reason('easy-session')],
      })
    }
    // What the easy days cannot hold goes to the long session, up to its limit, but never in a taper, which cuts volume: a Taper whose running days a B race takes would pile them onto a three-hour long run a week before a marathon.
    if (
      long !== undefined &&
      left >= 5 &&
      request.purpose.params.phase !== 'taper'
    ) {
      const wished = Math.min(
        longestLong(sport, long.day),
        round5(long.minutes + left)
      )
      long.minutes = Math.min(wished, mostOn(sport, long.day))
      if (wished > long.minutes) long.wished = wished
    }
  }

  // The load limit and the Athlete's hours are hard limits: trim until both hold.
  const build = () =>
    drafts
      .toSorted((a, b) => a.day - b.day || order(a) - order(b))
      .map((draft) =>
        workoutOf(request, draft, [
          ...placeOf(request, draft, drafts),
          ...(days[draft.day]?.reasons ?? []),
        ])
      )
  const totals = (
    workouts: readonly (EnduranceWorkout | StrengthWorkout)[]
  ) => ({
    load: workouts.reduce((sum, w) => sum + w.trainingLoad, 0),
    minutes: workouts.reduce((sum, w) => sum + w.minutes, 0),
  })
  let workouts = build()
  // A Sport that time off leaves the Week grows only so fast, so its missing Sport's load is dropped rather than piled onto it.
  for (const [sport, cap] of Object.entries(request.sportMostLoad ?? {}) as [
    EnduranceSport,
    { most: number; busiest: number },
  ][]) {
    const sportLoad = () =>
      workouts.reduce(
        (sum, w) => (w.sport === sport ? sum + w.trainingLoad : sum),
        0
      )
    const from = Math.max(sportCapped[sport] ?? 0, sportLoad())
    if (sportCapped[sport] === undefined && from <= cap.most) continue
    while (sportLoad() > cap.most && trim(drafts, sport)) workouts = build()
    reasons.push(
      reason('sport-capped', {
        sport,
        from,
        to: sportLoad(),
        busiest: cap.busiest,
      })
    )
  }
  const before = totals(workouts)
  let now = before
  let strengthTrimmed: Reason | null = null
  while (now.load > request.ceiling || now.minutes > request.mostMinutes) {
    const hadStrength = drafts.some((d) => d.kind === 'strength')
    if (!trim(drafts)) break
    if (hadStrength && !drafts.some((d) => d.kind === 'strength'))
      strengthTrimmed = reason(
        'strength-trimmed',
        now.load > request.ceiling
          ? { limit: 'load' }
          : { limit: 'hours', minutes: now.minutes, most: request.mostMinutes }
      )
    workouts = build()
    now = totals(workouts)
  }
  if (strengthTrimmed !== null) reasons.push(strengthTrimmed)
  else if (
    request.strength !== null &&
    !drafts.some((d) => d.kind === 'strength')
  ) {
    // A day the trim freed, by taking a long or hard session out, was over the same limit with strength on it.
    const trimmed =
      before.load > request.ceiling
        ? reason('strength-trimmed', { limit: 'load' })
        : before.minutes > request.mostMinutes
          ? reason('strength-trimmed', {
              limit: 'hours',
              minutes: before.minutes,
              most: request.mostMinutes,
            })
          : null
    const why = whyNoStrength(request.days, drafts, fallback, trimmed)
    if (why !== null) reasons.push(why)
  }
  const runsCapped = holdRuns(request, drafts, noLong.has('running'))
  // Only the reasons change, so the Workouts stay as filled, trimmed and held.
  keepReasonsTrue(drafts)
  workouts = build()
  now = totals(workouts)
  if (before.load > request.ceiling)
    reasons.push(
      reason('trimmed-to-ceiling', { from: before.load, to: now.load })
    )
  else if (before.minutes > request.mostMinutes)
    reasons.push(
      reason('trimmed-to-availability', {
        from: before.minutes,
        to: now.minutes,
      })
    )

  const events: GoalEventWorkout[] = days.flatMap((rule) =>
    rule.events.map((event) => ({
      kind: 'goal-event' as const,
      date: dayOf(rule.n),
      sport: event.sport,
      goalEventId: event.id,
      reasons: [
        request.purpose,
        reason('goal-event', { goalEvent: event.id, priority: event.priority }),
        ...rule.confirm,
      ],
    }))
  )
  return {
    runsCapped,
    workouts: [...workouts, ...events].toSorted((a, b) =>
      byText(a.date, b.date)
    ),
    trainingLoad: now.load,
    minutes: now.minutes,
    reasons,
    droppedLong,
    noRoom,
  }
}

/**
 * Holds each run to 10% over the longest of the 30 days before it, in day
 * order, once the trim has set the lengths the later ones grow from, and
 * gives each run held the reason. It only shortens, so the load limit and the
 * Athlete's hours still hold. True when it held any.
 */
const holdRuns = (
  request: WeekRequest,
  drafts: readonly Draft[],
  noLongRun: boolean
): boolean => {
  if (request.runsBefore === undefined) return false
  const runs = [...request.runsBefore]
  let held = false
  for (const draft of drafts
    .filter(({ sport }) => sport === 'running')
    .toSorted((a, b) => a.day - b.day)) {
    const n = request.days[draft.day]?.n ?? 0
    const longest = longestRunBefore(runs, n)
    const most = mostRunMinutes(longest)
    const wished = draft.wished ?? draft.minutes
    if (draft.kind === 'hard') while (draft.minutes > most && shorten(draft));
    else draft.minutes = Math.min(draft.minutes, most)
    if (
      draft.minutes <= most &&
      // The trim can have taken a run further down than the limit did.
      ((wished > draft.minutes &&
        (draft.kind === 'hard' || draft.minutes > most - STEP_MINUTES)) ||
        (noLongRun && most < LONG_LEAST_MINUTES.running))
    ) {
      draft.reasons.push(reason('run-capped', { most, longest }))
      held = true
    }
    runs.push({ n, minutes: draft.minutes })
  }
  return held
}

/**
 * Why a Week that would hold strength ends without it, judged on the Week as
 * filled and trimmed; null for a Week fully off.
 */
const whyNoStrength = (
  days: readonly DayRule[],
  drafts: readonly Draft[],
  fallback: boolean,
  trimmed: Reason | null
): Reason | null => {
  if (days.every((rule) => !rule.preferred || rule.off)) return null
  const on = (i: number, ...kinds: Draft['kind'][]) =>
    drafts.some((d) => d.day === i && kinds.includes(d.kind))
  const event = (i: number) => (days[i]?.events.length ?? 0) > 0
  // Strength is placed before easy sessions, so only hard and long ones take its slot.
  const free = (rule: DayRule, i: number) =>
    rule.slots - drafts.filter((d) => d.day === i && d.kind !== 'easy').length >
    0
  // Away from hard and long sessions and Goal Events, and never the day before a hard one or a Goal Event.
  const apart = (i: number) =>
    !on(i, 'hard', 'long') && !event(i) && !on(i + 1, 'hard') && !event(i + 1)
  const could = days.flatMap((rule, i) =>
    rule.strength &&
    free(rule, i) &&
    ((on(i, 'hard') && rule.slots >= 2) || apart(i))
      ? [i]
      : []
  )
  // Time off or a race that took a day strength could have had is the real cause, whatever else the Week did.
  const kept = days.flatMap((rule, i) =>
    rule.preferred && rule.strengthOut !== null && apart(i)
      ? [rule.strengthOut]
      : []
  )
  const away = kept.find(({ code }) => code === 'strength-time-off') ?? kept[0]
  if (away !== undefined) return away
  // Filled without strength before a long session, the Week turned it back, since there it cost the Week a long or hard session or some load.
  if (
    !fallback &&
    could.length > 0 &&
    could.every((i) => on(i + 1, 'long') && !on(i, 'hard'))
  )
    return reason('strength-turned-back')
  // Once strength is placed after the hard-share cap, only the trim frees a day it could have had.
  if (could.length > 0 && trimmed !== null) return trimmed
  // In the Week the plan starts, the days before it are not the Athlete's to fill.
  const from = days.findIndex((rule) => rule.started)
  return reason(
    'strength-no-room',
    from > 0 ? { from: WEEKDAYS[from] ?? 'monday' } : {}
  )
}

/** Why a session sits on its day: one of the Athlete's days, and for a long or hard one, where the Week put it. */
const placeOf = (
  request: WeekRequest,
  draft: Draft,
  drafts: readonly Draft[]
): Reason[] => {
  const weekday = WEEKDAYS[draft.day] ?? 'monday'
  const shared = drafts.some(
    (other) => other !== draft && other.day === draft.day
  )
  const reasons = [reason(shared ? 'double-day' : 'preferred-day', { weekday })]
  if (draft.kind === 'long')
    reasons.push(
      reason('long-day', {
        weekday,
        wanted:
          WEEKDAYS[LONG_PREFERENCE[draft.sport as EnduranceSport][0] ?? 6] ??
          'sunday',
      })
    )
  if (draft.kind === 'hard') {
    // The last day of the Week before counts as day -1.
    const keyDays = [
      ...drafts.flatMap((other) =>
        other !== draft && (other.kind === 'hard' || other.kind === 'long')
          ? [other.day]
          : []
      ),
      ...request.days.flatMap((rule, i) => (rule.events.length > 0 ? [i] : [])),
      ...(request.keyDayBefore ? [-1] : []),
    ]
    if (keyDays.length > 0)
      reasons.push(
        reason('hard-days-apart', {
          days: Math.min(...keyDays.map((day) => Math.abs(day - draft.day))),
        })
      )
  }
  return reasons
}

/**
 * The cap and the trim take sessions away and shorten long ones after their
 * reasons were set, so each reason is made to say what the Week ends with.
 */
const keepReasonsTrue = (drafts: Draft[]): void => {
  const replace = (
    draft: Draft,
    codes: readonly Reason['code'][],
    to: Reason
  ) => {
    const at = draft.reasons.findIndex(({ code }) => codes.includes(code))
    if (at >= 0) draft.reasons[at] = to
  }
  // Numbered by day, as the Athlete meets them.
  const hard = drafts
    .filter((d) => d.reasons.some(({ code }) => code === 'hard-session'))
    .toSorted((a, b) => a.day - b.day)
  hard.forEach((draft, i) =>
    replace(
      draft,
      ['hard-session'],
      reason('hard-session', { number: i + 1, of: hard.length })
    )
  )
  const on = (kind: Draft['kind'], day: number) =>
    drafts.some((d) => d.kind === kind && d.day === day)
  for (const draft of drafts) {
    if (draft.kind === 'strength')
      replace(
        draft,
        [
          'strength-on-hard-day',
          'strength-away-from-key-days',
          'strength-before-long-session',
        ],
        reason(
          on('hard', draft.day)
            ? 'strength-on-hard-day'
            : on('long', draft.day + 1)
              ? 'strength-before-long-session'
              : 'strength-away-from-key-days'
        )
      )
    const least = LONG_LEAST_MINUTES[draft.sport as EnduranceSport]
    if (draft.kind === 'long' && draft.minutes < least)
      replace(
        draft,
        ['long-session'],
        reason('long-session-trimmed', { least })
      )
  }
}

const ORDER: Readonly<Record<Draft['kind'], number>> = {
  hard: 0,
  long: 1,
  easy: 2,
  strength: 3,
}
const order = (draft: Draft): number => ORDER[draft.kind]

/** Takes one small step off the Week: shorter easy and long sessions first, then whole sessions, hard ones last. */
/** Trims the Week a step, only in `sport` when one is named. */
const trim = (drafts: Draft[], sport?: EnduranceSport): boolean => {
  const mine = (d: Draft) => sport === undefined || d.sport === sport
  const running = drafts.reduce(
    (sum, d) => (d.sport === 'running' ? sum + d.minutes : sum),
    0
  )
  const steadies = drafts
    .filter(
      (d) =>
        mine(d) &&
        (d.kind === 'easy' || d.kind === 'long') &&
        d.minutes > EASY_LEAST_MINUTES
    )
    .toSorted((a, b) => b.minutes - a.minutes || b.day - a.day)
  const longest = steadies[0]
  // Or it would never grow; unless that would put it past its share of the Week's running.
  const keeps =
    longest !== undefined &&
    longest.minutes <= (longest.keptAt ?? 0) &&
    (longest.sport === 'cycling' ||
      longest.minutes <= GROWN_LONG_RUN_MOST_SHARE * (running - STEP_MINUTES))
  const steady =
    (keeps
      ? steadies.find(
          ({ kind, sport: each }) => kind === 'easy' && each === longest?.sport
        )
      : undefined) ?? longest
  if (steady !== undefined) {
    steady.minutes = Math.max(EASY_LEAST_MINUTES, steady.minutes - STEP_MINUTES)
    return true
  }
  const remove = (kind: Draft['kind']): boolean => {
    const found = drafts
      .filter((d) => d.kind === kind && mine(d))
      .toSorted((a, b) => a.minutes - b.minutes || b.day - a.day)[0]
    if (found === undefined) return false
    drafts.splice(drafts.indexOf(found), 1)
    return true
  }
  return (
    remove('easy') ||
    remove('long') ||
    (sport === undefined && remove('strength')) ||
    remove('hard')
  )
}
