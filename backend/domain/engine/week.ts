import type { DayRule } from './calendar'
import { dayOf } from './days'
import type { EnduranceSport, GoalEvent, SportThresholds } from './inputs'
import {
  BANDS,
  ENDURANCE_LOAD_PER_MINUTE,
  type Intensity,
  loadOf,
  STRENGTH_FACTOR,
} from './intensity'
import {
  type EnduranceWorkout,
  type GoalEventWorkout,
  type IntervalSet,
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
  LONG_LEAST_MINUTES,
  HARD_MOST_LOAD_SHARE,
  longShare,
  longMostMinutes,
  OTHER_LONG_FROM_MINUTES,
} from './rules'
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
  readonly strength: TemplateName | null
  readonly progress: number
  readonly target: number
  readonly ceiling: number
  readonly mostMinutes: number
  /** Whether the day before this Monday held a hard session or a Goal Event. */
  readonly hardDayBefore: boolean
  readonly thresholds: readonly SportThresholds[]
}

export interface FilledWeek {
  readonly workouts: readonly Workout[]
  readonly trainingLoad: number
  readonly minutes: number
  readonly reasons: readonly Reason[]
}

const round5 = (minutes: number): number => Math.round(minutes / 5) * 5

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

const noThreshold = (request: WeekRequest, sport: EnduranceSport): Reason[] =>
  hasTargets(targetsFor(sport, 'endurance', thresholdsOf(request, sport)))
    ? []
    : [reason('no-threshold', { sport })]

interface Draft {
  readonly day: number
  readonly kind: 'easy' | 'long' | 'hard' | 'strength'
  readonly sport: EnduranceSport | 'strength'
  readonly template: TemplateName
  minutes: number
  progress: number
  readonly reasons: Reason[]
}

const intervalsOf = (
  shape: IntervalShape,
  progress: number,
  sportMinutes: number
): { repeats: number; workMinutes: number; capped: boolean } => {
  const between = ([low, high]: readonly [number, number]) =>
    Math.round(low + (high - low) * progress)
  let repeats = between(shape.repeats)
  let workMinutes = between(shape.workMinutes)
  let capped = false
  if (shape.workShareCap !== null) {
    const most = shape.workShareCap * sportMinutes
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

const hardMinutesOf = (
  template: TemplateName,
  progress: number,
  sportMinutes: number
): number => {
  const shape = TEMPLATES[template].shape as IntervalShape
  const { repeats, workMinutes } = intervalsOf(shape, progress, sportMinutes)
  return (
    shape.warmUpMinutes +
    shape.coolDownMinutes +
    repeats * workMinutes +
    (repeats - 1) * shape.recoveryMinutes
  )
}

const workoutOf = (
  request: WeekRequest,
  draft: Draft,
  sportMinutes: Readonly<Partial<Record<EnduranceSport, number>>>,
  dayReasons: readonly Reason[]
): EnduranceWorkout | StrengthWorkout => {
  const date = dayOf(request.days[draft.day]?.n ?? 0)
  const template = TEMPLATES[draft.template]
  const shape = template.shape
  if (shape.kind === 'strength')
    return {
      kind: 'strength',
      date,
      sport: 'strength',
      template: draft.template,
      minutes: shape.minutes,
      trainingLoad: Math.round(loadOf(shape.minutes, STRENGTH_FACTOR)),
      exercises: shape.exercises,
      reasons: [...draft.reasons, ...dayReasons],
    }
  const sport = draft.sport as EnduranceSport
  const reasons = [
    ...draft.reasons,
    ...dayReasons,
    ...noThreshold(request, sport),
  ]
  if (shape.kind === 'steady') {
    const main = stepOf(
      request,
      sport,
      'steady',
      draft.minutes,
      shape.intensity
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
  const { repeats, workMinutes, capped } = intervalsOf(
    shape,
    draft.progress,
    sportMinutes[sport] ?? 0
  )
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
    reasons: capped
      ? [...reasons, reason('work-capped', { share: shape.workShareCap ?? 0 })]
      : reasons,
  }
}

const subsetsOf = (items: readonly number[], size: number): number[][] => {
  if (size === 0) return [[]]
  const result: number[][] = []
  items.forEach((item, i) => {
    for (const rest of subsetsOf(items.slice(i + 1), size - 1))
      result.push([item, ...rest])
  })
  return result
}

/** Hard days at least a day apart, across Sports and from the Week before, as far from long sessions as the days allow. */
export const hardDaysOf = (
  candidates: readonly number[],
  wanted: number,
  longDays: readonly number[],
  hardDayBefore: boolean,
  doubleDays: readonly number[] = []
): number[] => {
  for (let size = Math.min(wanted, candidates.length); size > 0; size--) {
    let best: number[] | null = null
    let bestScore = -Infinity
    for (const days of subsetsOf(candidates, size)) {
      const apart = days.every(
        (day, i) => i === 0 || day - (days[i - 1] ?? -9) >= 2
      )
      if (!apart || (hardDayBefore && days[0] === 0)) continue
      const besideLong = days.filter((day) =>
        longDays.some((long) => Math.abs(long - day) === 1)
      ).length
      const gaps = days.slice(1).map((day, i) => day - (days[i] ?? 0))
      const onDouble = days.filter((day) => doubleDays.includes(day)).length
      const score =
        -10 * besideLong +
        3 * onDouble +
        (gaps.length > 0 ? Math.min(...gaps) : 0)
      if (score > bestScore) {
        best = days
        bestScore = score
      }
    }
    if (best !== null) return best
  }
  return []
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

export const fillWeek = (request: WeekRequest): FilledWeek => {
  const { days, shares, anchorSport } = request
  const reasons: Reason[] = []
  const sports = (Object.keys(shares) as EnduranceSport[]).filter(
    (sport) =>
      (shares[sport] ?? 0) > 0 &&
      days.some((d) => d.slots > 0 && d.sports.includes(sport))
  )
  const usedSlots = days.map(() => 0)
  const estimate = Math.min(
    request.target / ENDURANCE_LOAD_PER_MINUTE,
    request.mostMinutes
  )
  const shareOf = (sport: EnduranceSport): number => {
    const total = sports.reduce((sum, each) => sum + (shares[each] ?? 0), 0)
    return total === 0 ? 0 : (shares[sport] ?? 0) / total
  }

  // Long sessions first, on the weekend where the Athlete has it.
  const longDays = new Map<number, EnduranceSport>()
  if (request.longSessions)
    for (const sport of sports.toSorted(
      (a, b) => Number(b === anchorSport) - Number(a === anchorSport)
    )) {
      if (
        sport !== anchorSport &&
        estimate * shareOf(sport) < OTHER_LONG_FROM_MINUTES
      )
        continue
      const day = LONG_PREFERENCE[sport].find((i) => {
        const rule = days[i]
        return (
          rule !== undefined &&
          rule.slots > 0 &&
          rule.long &&
          rule.sports.includes(sport) &&
          !longDays.has(i)
        )
      })
      if (day !== undefined) longDays.set(day, sport)
    }
  for (const day of longDays.keys()) usedSlots[day] = (usedSlots[day] ?? 0) + 1

  // Hard sessions, kept apart.
  const hardTemplates = request.hardTemplates.filter((name) =>
    sports.includes(TEMPLATES[name].sport as EnduranceSport)
  )
  const hardCandidates = days
    .map((rule, i) => ({ rule, i }))
    .filter(({ rule, i }) => rule.slots > 0 && rule.hard && !longDays.has(i))
    .map(({ i }) => i)
  const hardDays = hardDaysOf(
    hardCandidates,
    hardTemplates.length,
    [...longDays.keys()],
    request.hardDayBefore,
    // A hard day with room for a second session keeps strength on a day that is already hard.
    request.strength === null
      ? []
      : days.flatMap((rule, i) => (rule.slots >= 2 && rule.strength ? [i] : []))
  )
  if (hardDays.length < request.hardTemplates.length)
    reasons.push(
      reason('hard-sessions-reduced', {
        wanted: request.hardTemplates.length,
        planned: hardDays.length,
      })
    )
  const drafts: Draft[] = []
  hardDays.forEach((day, i) => {
    const template = hardTemplates[i] as TemplateName
    drafts.push({
      day,
      kind: 'hard',
      sport: TEMPLATES[template].sport,
      template,
      minutes: 0,
      progress: request.progress,
      reasons: [reason('hard-session', { number: i + 1, of: hardDays.length })],
    })
    usedSlots[day] = (usedSlots[day] ?? 0) + 1
  })

  // Strength on a hard day's second session, or else away from the days that matter.
  if (request.strength !== null) {
    const hardDouble = hardDays.find((day) => {
      const rule = days[day]
      return rule !== undefined && rule.slots >= 2 && rule.strength
    })
    const keyDays = new Set([
      ...hardDays,
      ...longDays.keys(),
      ...days.flatMap((rule, i) => (rule.events.length > 0 ? [i] : [])),
    ])
    const easyDay = days
      .map((rule, i) => ({ rule, i }))
      .filter(
        ({ rule, i }) =>
          rule.slots - (usedSlots[i] ?? 0) > 0 &&
          rule.strength &&
          !keyDays.has(i) &&
          !keyDays.has(i + 1)
      )
      .toSorted((a, b) => b.rule.slots - a.rule.slots || a.i - b.i)[0]?.i
    const day = hardDouble ?? easyDay
    if (day === undefined) reasons.push(reason('strength-no-room'))
    else {
      drafts.push({
        day,
        kind: 'strength',
        sport: 'strength',
        template: request.strength,
        minutes: 0,
        progress: 0,
        reasons: [
          hardDouble === undefined
            ? reason('strength-away-from-key-days')
            : reason('strength-on-hard-day'),
        ],
      })
      usedSlots[day] = (usedSlots[day] ?? 0) + 1
    }
  }

  // Minutes: the hard and strength sessions are set; the rest of the target is easy riding and running.
  const sportMinutesEstimate = Object.fromEntries(
    sports.map((sport) => [sport, estimate * shareOf(sport)])
  ) as Partial<Record<EnduranceSport, number>>
  for (const draft of drafts)
    if (draft.kind === 'hard')
      draft.minutes = hardMinutesOf(
        draft.template,
        draft.progress,
        sportMinutesEstimate[draft.sport as EnduranceSport] ?? 0
      )
  const loadOfDraft = (draft: Draft) =>
    workoutOf(request, draft, sportMinutesEstimate, []).trainingLoad
  // Most of a Week stays easy: hard sessions go, last first, until they hold at most their share of the target.
  const hardDrafts = () => drafts.filter((d) => d.kind === 'hard')
  const hardLoad = () =>
    hardDrafts().reduce((sum, draft) => sum + loadOfDraft(draft), 0)
  const plannedHard = hardDrafts().length
  while (
    hardDrafts().length > 0 &&
    hardLoad() > HARD_MOST_LOAD_SHARE * request.target
  ) {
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
  let fixedMinutes = 0
  let fixedLoad = 0
  const hardBySport: Partial<Record<EnduranceSport, number>> = {}
  for (const draft of drafts) {
    if (draft.kind === 'hard') {
      const sport = draft.sport as EnduranceSport
      hardBySport[sport] = (hardBySport[sport] ?? 0) + draft.minutes
    }
    const built = workoutOf(request, draft, sportMinutesEstimate, [])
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

  const easyBySport: Partial<Record<EnduranceSport, number>> = {}
  for (const sport of sports) {
    const longDay = [...longDays].find(([, each]) => each === sport)?.[0]
    let easy = flexBySport[sport]
    if (longDay !== undefined) {
      const most = longMostMinutes(sport, request.anchor)
      const minutes = Math.min(
        easy,
        Math.min(
          most,
          Math.max(
            LONG_LEAST_MINUTES[sport],
            longShare(sport, enduranceMinutes * shareOf(sport)) *
              enduranceMinutes *
              shareOf(sport)
          )
        )
      )
      if (minutes >= LONG_LEAST_MINUTES[sport]) {
        drafts.push({
          day: longDay,
          kind: 'long',
          sport,
          template: sport === 'running' ? 'long-run' : 'long-ride',
          minutes: round5(minutes),
          progress: 0,
          reasons: [
            reason('long-session', {
              share: longShare(sport, enduranceMinutes * shareOf(sport)),
            }),
          ],
        })
        easy -= minutes
      } else usedSlots[longDay] = (usedSlots[longDay] ?? 0) - 1
    }
    easyBySport[sport] = easy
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
        minutes < EASY_LEAST_MINUTES
          ? 0
          : Math.max(
              1,
              Math.round(minutes / EASY_AIM_MINUTES[sport]),
              Math.ceil(minutes / EASY_MOST_MINUTES[sport])
            ),
      ]
    })
  ) as Record<EnduranceSport, number>
  const nominalLeft = { ...easyBySport } as Record<EnduranceSport, number>
  const placed: { day: number; sport: EnduranceSport }[] = []
  for (const day of slots) {
    const rule = days[day]
    if (rule === undefined) continue
    const sport = sports
      .filter((each) => rule.sports.includes(each) && sessionsLeft[each] > 0)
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
    const mine = placed.filter((each) => each.sport === sport)
    const per = (easyBySport[sport] ?? 0) / Math.max(1, mine.length)
    let left = easyBySport[sport] ?? 0
    for (const { day } of mine) {
      const minutes = Math.max(
        EASY_LEAST_MINUTES,
        Math.min(
          round5(per),
          EASY_MOST_MINUTES[sport],
          days[day]?.mostMinutes ?? Infinity
        )
      )
      left -= minutes
      drafts.push({
        day,
        kind: 'easy',
        sport,
        template: sport === 'running' ? 'easy-run' : 'endurance-ride',
        minutes,
        progress: 0,
        reasons: [reason('easy-session')],
      })
    }
    // What the easy days cannot hold goes to the long session, up to its limit.
    const long = drafts.find((d) => d.kind === 'long' && d.sport === sport)
    if (long !== undefined && left >= 5)
      long.minutes = Math.min(
        longMostMinutes(sport, request.anchor),
        round5(long.minutes + left)
      )
  }

  // The load limit and the Athlete's hours are hard limits: trim until both hold.
  const build = () =>
    drafts
      .toSorted((a, b) => a.day - b.day || order(a) - order(b))
      .map((draft) =>
        workoutOf(
          request,
          draft,
          sportMinutesEstimate,
          days[draft.day]?.reasons ?? []
        )
      )
  const totals = (
    workouts: readonly (EnduranceWorkout | StrengthWorkout)[]
  ) => ({
    load: workouts.reduce((sum, w) => sum + w.trainingLoad, 0),
    minutes: workouts.reduce((sum, w) => sum + w.minutes, 0),
  })
  let workouts = build()
  const before = totals(workouts)
  let now = before
  while (now.load > request.ceiling || now.minutes > request.mostMinutes) {
    if (!trim(drafts)) break
    workouts = build()
    now = totals(workouts)
  }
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
        reason('goal-event', { priority: event.priority, name: event.name }),
      ],
    }))
  )
  return {
    workouts: [...workouts, ...events].toSorted((a, b) =>
      a.date.localeCompare(b.date)
    ),
    trainingLoad: now.load,
    minutes: now.minutes,
    reasons,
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
const trim = (drafts: Draft[]): boolean => {
  const steady = drafts
    .filter(
      (d) =>
        (d.kind === 'easy' || d.kind === 'long') &&
        d.minutes > EASY_LEAST_MINUTES
    )
    .toSorted((a, b) => b.minutes - a.minutes || b.day - a.day)[0]
  if (steady !== undefined) {
    steady.minutes -= 5
    return true
  }
  const remove = (kind: Draft['kind']): boolean => {
    const found = drafts
      .filter((d) => d.kind === kind)
      .toSorted((a, b) => a.minutes - b.minutes || b.day - a.day)[0]
    if (found === undefined) return false
    drafts.splice(drafts.indexOf(found), 1)
    return true
  }
  return (
    remove('easy') || remove('long') || remove('strength') || remove('hard')
  )
}
