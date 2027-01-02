import { covers, type DayRule, dayRule } from './calendar'
import { byText, type Day, dayNumber, dayOf, mondayOf } from './days'
import type { EnduranceSport, GoalEvent, PlanInput } from './inputs'
import {
  growsLongRun,
  longestRunBefore,
  longRideAim,
  longRunAim,
  longRunKept,
  mostRunMinutes,
  type RunOn,
} from './run-length'
import { limitOf, racesThrough, withPain } from './pain'
import type { Phase, Reason, SeasonPlan, Week } from './plan'
import { reason } from './plan'
import { takesJump } from './preferences'
import {
  AFTER_RECOVERY_LEVEL,
  ENDURANCE_SPORTS,
  FLOOR_LOAD,
  hardSessionsWanted,
  hardTemplatesOf,
  OTHER_SHARE_WITH_EVENT,
  OTHER_SHARE_WITHOUT_EVENT,
  RAMP_CAP,
  RAMP_WINDOW_WEEKS,
  RETURN_DAYS,
  restartFactor,
  SPORT_FLOOR_LOAD,
  stillTrains,
  strengthFor,
  WEEK_SHARE,
} from './rules'
import {
  isUsual,
  returnCaps,
  returnShareIn,
  returnShareOn,
  timeOffBefore,
} from './time-off-return'
import { inSeasonOrder, timelineOf, type WeekFrame } from './season'
import type { TemplateName } from './templates'
import { ENGINE_VERSION } from './version'
import { fillWeek, type WeekRequest } from './week'

/** The Training Load of each of the four Weeks before the plan, oldest first, in one Sport when one is named. */
export const historyLoads = (
  input: PlanInput,
  sport?: EnduranceSport
): number[] => {
  const start = mondayOf(dayNumber(input.startsOn))
  return Array.from({ length: RAMP_WINDOW_WEEKS }, (_, i) => {
    const monday = start - 7 * (RAMP_WINDOW_WEEKS - i)
    return Math.round(
      input.recentActivities
        .filter((each) => {
          const n = dayNumber(each.on)
          return (
            n >= monday &&
            n < monday + 7 &&
            (sport === undefined || each.sport === sport)
          )
        })
        .reduce((sum, each) => sum + each.trainingLoad, 0)
    )
  })
}

/** The most Training Load a Week may hold: 10% over the busiest of the four before it, and never under two easy hours. */
export const ceilingAfter = (previous: readonly number[]): number =>
  Math.max(
    Math.floor(RAMP_CAP * Math.max(0, ...previous.slice(-RAMP_WINDOW_WEEKS))),
    FLOOR_LOAD
  )

const sportsOf = (
  input: PlanInput,
  start: number,
  ahead: readonly GoalEvent[],
  tradeOffs: Reason[]
): EnduranceSport[] => {
  const chosen = input.sports
  if (chosen === undefined)
    return ENDURANCE_SPORTS.filter(
      (sport) =>
        input.goalEvents.some(
          (event) => event.sport === sport && dayNumber(event.date) >= start
        ) ||
        input.recentActivities.some(
          (each) => each.sport === sport && dayNumber(each.on) < start
        )
    )
  // A Goal Event ahead in a Sport the Athlete left out brings that Sport back, so the plan still trains towards it.
  for (const event of ahead)
    if (!chosen.includes(event.sport))
      tradeOffs.push(
        reason('goal-event-sport-added', {
          goalEvent: event.id,
          sport: event.sport,
        })
      )
  return ENDURANCE_SPORTS.filter(
    (sport) =>
      chosen.includes(sport) || ahead.some((event) => event.sport === sport)
  )
}

/** Whether strength is planned: when chosen, with or without a gym, or for an Athlete who never chose, whenever they can get to a gym. */
export const plansStrength = (input: PlanInput): boolean =>
  input.sports === undefined
    ? input.availability.gymAccess
    : input.sports.includes('strength')

const busiestSport = (
  input: PlanInput,
  sports: readonly EnduranceSport[]
): EnduranceSport => {
  const loadOf = (sport: EnduranceSport) =>
    input.recentActivities
      .filter((each) => each.sport === sport)
      .reduce((sum, each) => sum + each.trainingLoad, 0)
  return sports.toSorted((a, b) => loadOf(b) - loadOf(a))[0] ?? 'running'
}

const sharesFor = (
  anchorSport: EnduranceSport,
  sports: readonly EnduranceSport[],
  input: PlanInput,
  days: readonly DayRule[]
): Partial<Record<EnduranceSport, number>> => {
  // A Restriction may allow a Sport the Athlete does not do, such as cycling for a runner, and it keeps the other Sport's share.
  const extra = ENDURANCE_SPORTS.find(
    (sport) =>
      !sports.includes(sport) && days.some((d) => d.sports.includes(sport))
  )
  if (extra !== undefined)
    return {
      ...sharesFor(anchorSport, sports, input, []),
      [extra]: OTHER_SHARE_WITHOUT_EVENT / (1 - OTHER_SHARE_WITHOUT_EVENT),
    }
  if (!sports.includes(anchorSport) || sports.length === 1)
    return Object.fromEntries(sports.map((sport) => [sport, 1]))
  const other = sports.find((sport) => sport !== anchorSport) as EnduranceSport
  const otherShare = input.goalEvents.some((event) => event.sport === other)
    ? OTHER_SHARE_WITH_EVENT
    : OTHER_SHARE_WITHOUT_EVENT
  return { [anchorSport]: 1 - otherShare, [other]: otherShare }
}

// Each Sport's hard sessions for the Week, the Anchor's Sport first.
const hardListsFor = (
  frame: WeekFrame,
  anchorSport: EnduranceSport,
  sports: readonly EnduranceSport[]
) =>
  [anchorSport, ...sports.filter((sport) => sport !== anchorSport)]
    .filter((sport) => sports.includes(sport))
    .map((sport) => hardTemplatesOf(sport, frame.phase, frame.anchor))

const hardTemplatesFor = (
  lists: readonly (readonly TemplateName[])[],
  wanted: number
): TemplateName[] => {
  const picked: TemplateName[] = []
  for (let round = 0; picked.length < wanted && round < 4; round++)
    for (const list of lists) {
      const name = list[round % list.length]
      if (name !== undefined && picked.length < wanted) picked.push(name)
    }
  return picked
}

/** The Week's Phase, its place there and the Goal Event it builds towards, which every Workout of it serves. */
const purposeOf = (
  frames: readonly WeekFrame[],
  index: number,
  weekKind: Week['kind']
): Reason => {
  const frame = frames[index] as WeekFrame
  const phase = frames.filter((each) => each.phaseNumber === frame.phaseNumber)
  return reason('purpose', {
    phase: frame.phase,
    weekKind,
    week: phase.indexOf(frame) + 1,
    weeks: phase.length,
    ...(frame.anchor === null ? {} : { goalEvent: frame.anchor.id }),
  })
}

/** The last B race in a Week that it is not the Anchor of. */
const bRaceOf = (
  events: readonly GoalEvent[],
  frame: WeekFrame
): { day: number; goalEvent: string } | null => {
  const race = events
    .filter((event) => event.priority === 'B' && event.id !== frame.anchor?.id)
    .at(-1)
  return race === undefined
    ? null
    : { day: dayNumber(race.date) - frame.monday, goalEvent: race.id }
}

/**
 * What a Scenario asks of the plan that no input of the Athlete says, so the
 * engine plans it as it plans any Season Plan; a Version never holds one.
 */
export interface WhatIf {
  /** Hours a Week moved to this Sport, or away from it when negative, out of the Availability's hours, which the Scenario already moved by as much. */
  readonly sportHours?: {
    readonly sport: EnduranceSport
    readonly hours: number
  }
  /** The share of each Week's usual target and hours to aim for, below 1 for less volume overall. */
  readonly volume?: number
  /** Strength twice a Week, rather than once. */
  readonly strengthTwice?: boolean
  /** The Monday the what-if starts, the Weeks before it planned without it; every Week when left out. */
  readonly from?: Day
  /** Keeps a return from time off within the usual load limit too, for a missed Week the Athlete's own Interruptions will not hold. */
  readonly withinLimit?: boolean
}

/** The Sport's share of the endurance time moved by the hours a Scenario moves to or from it, the others' shrinking or growing in proportion. */
const shiftedShares = (
  shares: Partial<Record<EnduranceSport, number>>,
  { sport, hours }: NonNullable<WhatIf['sportHours']>,
  hoursAfter: number
): Partial<Record<EnduranceSport, number>> => {
  const total = Object.values(shares).reduce((sum, each) => sum + each, 0)
  if (total === 0 || hoursAfter <= 0) return shares
  const before = (shares[sport] ?? 0) / total
  const after = Math.min(
    1,
    Math.max(0, (before * (hoursAfter - hours) + hours) / hoursAfter)
  )
  return Object.fromEntries(
    ENDURANCE_SPORTS.flatMap((each) => {
      if (each === sport) return [[each, after]]
      const share = shares[each]
      if (share === undefined) return []
      return [
        [
          each,
          before === 1 ? 0 : ((share / total) * (1 - after)) / (1 - before),
        ],
      ]
    })
  )
}

/** How many loading Weeks come from this Week up to Peak, this one included; the last before a Taper with no Peak counts as Peak does. */
const loadingWeeksToPeak = (
  frames: readonly WeekFrame[],
  index: number
): number => {
  const until = frames.findIndex(
    ({ kind }, i) =>
      i > index &&
      kind !== 'loading' &&
      kind !== 'recovery' &&
      kind !== 'b-event'
  )
  const ahead = frames.slice(index, until === -1 ? frames.length : until)
  return Math.max(
    0,
    ahead.filter(({ kind }) => kind === 'loading').length -
      (frames[until]?.kind === 'peak' ? 0 : 1)
  )
}

/** Whether a Week counts towards the three loading Weeks before a lighter one. */
export const isLoading = (week: Week): boolean =>
  week.kind === 'loading' &&
  // Time off already gave the rest of the recovery Week this one stands in for.
  !week.reasons.some(({ code }) => code === 'rest-already-taken')

/**
 * How many loading Weeks in a row a Season Plan holds right before the Week
 * of a day, with those its input says came before it, for the input of a
 * Draft from that day. Weeks no plan held, before it or since it ended,
 * break the rhythm, so they count none.
 */
export const loadingWeeksUpTo = (
  input: PlanInput,
  plan: SeasonPlan,
  day: Day
): number => {
  const monday = mondayOf(dayNumber(day))
  const first = mondayOf(dayNumber(plan.startsOn))
  if (monday < first) return 0
  const before = plan.phases
    .flatMap((phase) => phase.weeks)
    .filter((week) => dayNumber(week.startsOn) < monday)
  const last = before.at(-1)
  if (
    (last === undefined ? first - 7 : dayNumber(last.startsOn)) + 7 !==
    monday
  )
    return 0
  const lighter = before.findLastIndex((week) => !isLoading(week))
  return lighter === -1
    ? before.length + (input.loadingWeeksBefore ?? 0)
    : before.length - 1 - lighter
}

/**
 * The Season Plan for these inputs. Pure: the same inputs and engine version
 * always give the same plan, whatever order the lists arrive in.
 */
export const planSeason = (raw: PlanInput, asked: WhatIf = {}): SeasonPlan => {
  const input = withPain(raw)
  const startDay = dayNumber(input.startsOn)
  const tradeOffs: Reason[] = []
  const goalEvents = inSeasonOrder(input.goalEvents)
  for (const event of goalEvents)
    if (dayNumber(event.date) < startDay)
      tradeOffs.push(reason('goal-event-in-the-past', { goalEvent: event.id }))
  const interruptions = input.interruptions.toSorted(
    (a, b) => byText(a.startsOn, b.startsOn) || byText(a.id, b.id)
  )
  // No Goal Event overrides an Interruption: one inside it is left out, for the Athlete to move or drop. Inside pain alone it stays, for them to confirm.
  const ahead = goalEvents.filter((event) => {
    const n = dayNumber(event.date)
    if (n < startDay) return false
    const covering = interruptions.filter((each) => covers(each, n))
    const blocking = covering.find((each) => each.type !== 'pain')
    if (blocking !== undefined)
      tradeOffs.push(
        reason('goal-event-during-interruption', {
          goalEvent: event.id,
          ...limitOf(blocking),
        })
      )
    return racesThrough(covering)
  })
  for (const each of interruptions)
    if (each.endsOn === null)
      tradeOffs.push(
        reason('until-cleared', { interruption: each.id, from: each.startsOn })
      )

  const own = sportsOf(input, startDay, ahead, tradeOffs)
  const added = asked.sportHours
  // Hours moved to a Sport the Athlete does not train yet bring it in.
  const sports =
    added !== undefined && added.hours > 0 && !own.includes(added.sport)
      ? ENDURANCE_SPORTS.filter(
          (sport) => own.includes(sport) || sport === added.sport
        )
      : own
  if (sports.length === 0) tradeOffs.push(reason('no-sport-known'))
  const strength = plansStrength(input)
  const timeline = timelineOf(
    startDay,
    ahead,
    busiestSport(input, sports),
    input.loadingWeeksBefore ?? 0
  )
  tradeOffs.push(...timeline.tradeOffs)

  const calendar = {
    startsOn: startDay,
    availability: input.availability,
    interruptions,
    goalEvents: ahead,
    sports,
    strength,
  }
  // The same days without the Sports Still Possible, to know what a Week they limit would have held.
  const unlimitedCalendar = {
    ...calendar,
    interruptions: interruptions.filter((each) => !stillTrains(each)),
  }
  const preferredCount = input.availability.preferredDays.length

  const history = historyLoads(input)
  const loads = [...history]
  // Each Sport's own Weeks, so one that time off leaves alone grows only from its own load.
  const sportLoads = Object.fromEntries(
    ENDURANCE_SPORTS.map((sport) => [sport, historyLoads(input, sport)])
  ) as Record<EnduranceSport, number[]>
  const historyAverage = Math.round(
    history.reduce((sum, load) => sum + load, 0) / history.length
  )
  // Time off and the return from it say nothing of what the Athlete usually does, unless they leave less than a week to go by.
  const usual = Array.from(
    { length: 7 * RAMP_WINDOW_WEEKS },
    (_, i) => mondayOf(startDay) - 1 - i
  ).filter((n) => isUsual(interruptions, n))
  const usualDays = new Set(usual)
  const usualAverage =
    usual.length < 7
      ? historyAverage
      : Math.min(
          Math.max(0, ...history),
          Math.round(
            (7 *
              input.recentActivities
                .filter(({ on }) => usualDays.has(dayNumber(on)))
                .reduce((sum, { trainingLoad }) => sum + trainingLoad, 0)) /
              usual.length
          )
        )
  const before = input.beforeTimeOff
  const startLevel =
    before === undefined
      ? usualAverage
      : Math.round(
          before.weeklyLoads.reduce((sum, load) => sum + load, 0) /
            Math.max(1, before.weeklyLoads.length)
        )
  let level = Math.max(startLevel, FLOOR_LOAD)
  let preLevel = level
  // What the last loading Weeks held, so one that falls short never lowers the Weeks after it.
  let held: number[] = []
  // Time off that runs up to the start counts in full towards the restart.
  let daysOff = 0
  while (
    interruptions.some(
      (each) => !stillTrains(each) && covers(each, startDay - 1 - daysOff)
    )
  )
    daysOff += 1
  const capOf = returnCaps(raw, history)
  let busiestBefore = Math.max(0, ...(before?.weeklyLoads ?? history))
  // The return from time off in steps: from its first day until a full loading Week is back at the training before it.
  let returning: {
    readonly days: number
    readonly longestRun: number
    readonly longestRide: number
  } | null = null
  const timeOffFrom = timeOffBefore(raw)
  if (timeOffFrom !== null) {
    const firstOffBefore = dayNumber(timeOffFrom)
    if (daysOff === 0 || returnShareOn(interruptions, startDay) < 1)
      returning = {
        days: Array.from(
          { length: startDay - firstOffBefore },
          (_, i) => firstOffBefore + i
        ).filter((n) => returnShareOn(interruptions, n) === 1).length,
        longestRun: before?.longestRun ?? 0,
        longestRide: before?.longestRide ?? 0,
      }
    else if (before !== undefined || usual.length >= 7)
      level = preLevel * restartFactor(daysOff)
  }
  // A known gap: a session done the day before the plan starts is not looked at, so its first Monday may follow a hard one or strength.
  let keyDayBefore = false
  let strengthDayBefore = false
  let lastDaysOff = daysOff
  let restartBefore = daysOff > 0
  const weeks: { frame: WeekFrame; week: Week }[] = []
  // Every run done before the plan and planned so far, which the next ones grow from; none is known for an input from before they were passed.
  const runs: RunOn[] | undefined = input.recentRuns?.map(
    ({ on, minutes }) => ({ n: dayNumber(on), minutes })
  )
  const rides: RunOn[] | undefined = input.recentRides?.map(
    ({ on, minutes }) => ({ n: dayNumber(on), minutes })
  )
  // The longest run since the long run last started to grow, which the next Weeks never aim under.
  let longestLongRun = 0
  // The last day of time off long enough that the long run and ride no longer start from those before it.
  let lastLongOff = Math.max(
    -Infinity,
    ...interruptions.flatMap((each) =>
      each.endsOn !== null &&
      each.endsOn < input.startsOn &&
      !stillTrains(each) &&
      dayNumber(each.endsOn) - dayNumber(each.startsOn) + 1 >= RETURN_DAYS[0]
        ? [dayNumber(each.endsOn)]
        : []
    )
  )

  timeline.weeks.forEach((frame, index) => {
    const days: DayRule[] = Array.from({ length: 7 }, (_, i) =>
      dayRule(calendar, frame.monday + i)
    )
    const reasons: Reason[] = [...frame.reasons]
    const whatIf =
      asked.from !== undefined && frame.monday < dayNumber(asked.from)
        ? {}
        : asked
    const moved = whatIf.sportHours
    const hours =
      input.availability.hoursPerWeek -
      (moved === undefined ? (added?.hours ?? 0) : 0)
    // Time off already rested the Athlete, so a recovery Week while its restart still runs is not needed.
    const rested =
      frame.kind === 'recovery' && restartBefore && lastDaysOff >= 4
    const kind = rested ? 'loading' : frame.kind
    if (rested)
      reasons.push(reason('rest-already-taken', { days: lastDaysOff }))
    if (index === 0)
      reasons.push(
        startLevel >= FLOOR_LOAD
          ? reason('started-from-history', { weeklyLoad: startLevel })
          : reason('no-recent-training', { weeklyLoad: startLevel })
      )
    const busiest = Math.max(0, ...loads.slice(-RAMP_WINDOW_WEEKS))
    let ceiling = ceilingAfter(loads)

    const interrupted = days.filter((d) => d.interrupted && d.n >= startDay)
    const open = days.filter((d) => d.n >= startDay && !d.off)
    const returnShare = returnShareIn(input, frame.monday)
    const returnCap = capOf({ startsOn: dayOf(frame.monday), kind }, loads)
    if (interrupted.length > 0) {
      if (daysOff === 0) {
        preLevel = level
        busiestBefore = busiest
      }
      daysOff += interrupted.length
      lastDaysOff = daysOff
      const lastOff = Math.max(...interrupted.map(({ n }) => n))
      if (returnShareOn(interruptions, lastOff + 1) < 1) {
        const firstOff = lastOff - daysOff + 1
        returning = {
          longestRun:
            firstOff < startDay && before !== undefined
              ? before.longestRun
              : longestRunBefore(runs ?? [], firstOff),
          longestRide:
            firstOff < startDay && before !== undefined
              ? before.longestRide
              : longestRunBefore(rides ?? [], firstOff),
          ...returning,
          days: daysOff,
        }
        level = preLevel
      } else {
        returning = null
        level = preLevel * restartFactor(daysOff)
      }
      // After a short break only the first Week back starts lower; after a long one the level grows back from where it restarts.
      held = [daysOff > RETURN_DAYS[1] ? level : preLevel]
      if (daysOff >= RETURN_DAYS[0]) lastLongOff = lastOff
      reasons.push(reason('interruption', { days: interrupted.length }))
    } else if (returnCap !== null) {
      ceiling =
        asked.withinLimit === true
          ? Math.min(returnCap.cap, ceiling)
          : returnCap.cap
      reasons.push(
        reason('restart-capped', {
          cap: ceiling,
          busiestBefore: returnCap.busiest,
          daysOff: returning?.days ?? daysOff,
        })
      )
      daysOff = 0
    } else if (daysOff > 0) {
      const cap = Math.floor(busiestBefore * restartFactor(daysOff))
      if (cap < ceiling) {
        ceiling = Math.max(cap, FLOOR_LOAD)
        reasons.push(
          reason('restart-capped', {
            cap: ceiling,
            busiestBefore,
            daysOff,
          })
        )
      }
      daysOff = 0
    }

    const previousFrame = timeline.weeks[index - 1]
    if (previousFrame?.kind === 'after-event' && frame.kind !== 'after-event') {
      level *= AFTER_RECOVERY_LEVEL
      held = []
    }

    const share =
      kind === 'taper' || kind === 'event'
        ? (frame.taperShare ?? WEEK_SHARE.peak)
        : WEEK_SHARE[kind]
    if (kind === 'loading')
      reasons.push(reason('progression', { growth: WEEK_SHARE.loading }))
    else if (kind === 'recovery')
      reasons.push(reason('recovery-week', { share }))
    else if (kind === 'peak') reasons.push(reason('peak-hold'))
    else if (kind === 'taper' || kind === 'event')
      reasons.push(reason('taper', { share }))

    // What the Athlete already did this Week, before the plan starts, counts towards its limit.
    const done = Math.round(
      input.recentActivities
        .filter((each) => {
          const n = dayNumber(each.on)
          return n >= frame.monday && n < startDay
        })
        .reduce((sum, each) => sum + each.trainingLoad, 0)
    )
    if (done > 0) reasons.push(reason('already-done', { trainingLoad: done }))
    const doneIn = (sport: EnduranceSport) =>
      Math.round(
        input.recentActivities
          .filter((each) => {
            const n = dayNumber(each.on)
            return each.sport === sport && n >= frame.monday && n < startDay
          })
          .reduce((sum, each) => sum + each.trainingLoad, 0)
      )
    const limited = days.some(
      (d) =>
        d.n >= startDay &&
        d.reasons.some((each) => each.code === 'sports-still-possible')
    )
    // The load of a Sport left out would pile onto the one left, so that one takes at most the step a Week may: our own caution, as `RAMP_CAP` is.
    const sportMostLoad = limited
      ? Object.fromEntries(
          sports.map((sport) => {
            const sportBusiest = Math.max(
              0,
              ...sportLoads[sport].slice(-RAMP_WINDOW_WEEKS)
            )
            const most = Math.max(
              0,
              Math.max(Math.floor(RAMP_CAP * sportBusiest), SPORT_FLOOR_LOAD) -
                doneIn(sport)
            )
            return [sport, { most, busiest: sportBusiest }]
          })
        )
      : undefined
    const room = Math.max(0, ceiling - done)
    const usable = open.length / 7
    const volume = whatIf.volume ?? 1
    // A limited day in time off still trains, at no more than it did before returns came in steps.
    const limitedDays = open.filter((d) => d.interrupted).length
    const back =
      returning === null || open.length === 0
        ? 1
        : (limitedDays * restartFactor(daysOff) +
            (open.length - limitedDays) * returnShare) /
          open.length
    const wish = level * share * usable * back * volume
    const target = Math.floor(Math.min(wish, room))
    if (wish > room) reasons.push(reason('ramp-capped', { ceiling, busiest }))

    const anchorSport = timeline.anchorSport(frame)
    const hardLists = hardListsFor(frame, anchorSport, sports)
    const eventsInWeek = days.flatMap((d) => d.events)
    const racesInWeek = eventsInWeek.filter(
      (event) => event.id !== frame.anchor?.id
    ).length
    const wanted = Math.max(
      0,
      hardSessionsWanted(frame.phase, kind, hours) - racesInWeek
    )
    if (
      interrupted.length > 0 ||
      previousFrame?.anchor?.id !== frame.anchor?.id
    )
      longestLongRun = 0
    const buildsLongs = kind === 'loading' || kind === 'peak'
    const growing =
      runs !== undefined && growsLongRun(frame.anchor) && buildsLongs
    // What time off ended no longer counts, but for the share its return gives back.
    const longestSince = (sessions: readonly RunOn[], longestBefore: number) =>
      Math.max(
        longestRunBefore(
          sessions.filter(({ n }) => n > lastLongOff),
          frame.monday
        ),
        5 * Math.round((returnShare * longestBefore) / 5)
      )
    const longestRun = longestSince(runs ?? [], returning?.longestRun ?? 0)
    const grownRun =
      growing && growsLongRun(frame.anchor)
        ? Math.min(
            Math.max(
              longestLongRun,
              longRunAim(
                frame.anchor,
                kind === 'peak' ? 0 : loadingWeeksToPeak(timeline.weeks, index)
              )
            ),
            lastLongOff === -Infinity ? Infinity : mostRunMinutes(longestRun)
          )
        : 0
    const runAim =
      runs !== undefined && buildsLongs
        ? Math.max(grownRun, longRunKept(longestRun))
        : undefined
    const rideAim =
      rides !== undefined && buildsLongs
        ? longRideAim(
            longestSince(rides, returning?.longestRide ?? 0),
            ahead.find(
              ({ sport, priority, date }) =>
                sport === 'cycling' &&
                priority !== 'C' &&
                dayNumber(date) >= frame.monday
            ) ?? null,
            kind === 'loading' && returning === null
          )
        : undefined
    const request = (
      weekDays: readonly DayRule[],
      limits: WeekRequest['sportMostLoad']
    ): WeekRequest => ({
      days: [...weekDays],
      anchorSport,
      shares:
        moved === undefined
          ? sharesFor(
              anchorSport,
              added === undefined ? sports : own,
              input,
              weekDays
            )
          : shiftedShares(
              // A Sport the hours bring in starts from none of the time, not from the share the engine would give it.
              Object.fromEntries(
                Object.entries(
                  sharesFor(anchorSport, sports, input, weekDays)
                ).filter(
                  ([sport]) => sport !== moved.sport || own.includes(sport)
                )
              ),
              moved,
              hours
            ),
      anchor: frame.anchor,
      longSessions: kind !== 'event' && kind !== 'after-event',
      hardTemplates: hardTemplatesFor(hardLists, wanted),
      ...(frame.phase === 'build' &&
      kind === 'loading' &&
      hardLists.length === 2 &&
      wanted === 2
        ? {
            hardTurn: hardLists.flatMap(
              (list, i) => list[(i === 0) === frame.anchorVo2max ? 1 : 0] ?? []
            ),
          }
        : {}),
      strength: strength
        ? strengthFor(
            frame.phase,
            kind,
            input.availability.gymAccess,
            input.strengthFocus,
            // Not in a Week with pain, a limit or the easy days after time off, which a jump lands hardest on.
            (!input.availability.gymAccess ||
              (sports.includes('running') &&
                takesJump(input.exercisePreferences))) &&
              days.every(
                (d) =>
                  !d.interrupted &&
                  d.reasons.every(({ code }) => code !== 'easy-restart')
              )
          )
        : null,
      ...(whatIf.strengthTwice === true ? { strengthSessions: 2 } : {}),
      mobility: input.sports?.includes('mobility') ?? false,
      progress: frame.progress,
      target,
      ceiling: room,
      // Less volume takes its share of the time too, or a Week the Athlete's hours already cap would not change.
      mostMinutes: Math.floor(
        (volume *
          hours *
          60 *
          Math.min(
            weekDays.filter((d) => d.slots > 0).length,
            preferredCount
          )) /
          Math.max(1, preferredCount)
      ),
      keyDayBefore,
      strengthDayBefore,
      hardAfter: (({ hard, slots, off }) => hard && slots > 0 && !off)(
        dayRule(calendar, frame.monday + 7)
      ),
      eventDay:
        kind === 'event' && frame.anchor !== null
          ? dayNumber(frame.anchor.date) - frame.monday
          : null,
      bRace: bRaceOf(eventsInWeek, frame),
      thresholds: input.thresholds,
      strengthHistory: input.strengthHistory ?? [],
      ...(input.exercisePreferences === undefined
        ? {}
        : { exercisePreferences: input.exercisePreferences }),
      gymAccess: input.availability.gymAccess,
      purpose: purposeOf(timeline.weeks, index, kind),
      share: level > 0 ? Math.round((target / level) * 100) / 100 : 0,
      ...(runs === undefined ? {} : { runsBefore: runs.slice() }),
      ...(runAim === undefined ? {} : { longRunAim: runAim }),
      ...(rideAim === undefined ? {} : { longRideAim: rideAim }),
      ...(limits === undefined ? {} : { sportMostLoad: limits }),
    })
    const filled = fillWeek(request(days, sportMostLoad))
    // What the Week would have held without its Sports Still Possible or the limit on one run, which the level follows, so neither ever lowers the Weeks after it.
    const usualLoad =
      limited || filled.runsCapped
        ? fillWeek({
            ...request(
              limited
                ? Array.from({ length: 7 }, (_, i) =>
                    dayRule(unlimitedCalendar, frame.monday + i)
                  )
                : days,
              undefined
            ),
            runsBefore: undefined,
          }).trainingLoad
        : filled.trainingLoad
    for (const w of filled.workouts)
      if (w.kind !== 'goal-event' && w.sport === 'running') {
        runs?.push({ n: dayNumber(w.date), minutes: w.minutes })
        if (growing && w.kind === 'long')
          longestLongRun = Math.max(longestLongRun, w.minutes)
      } else if (w.kind !== 'goal-event' && w.sport === 'cycling')
        rides?.push({ n: dayNumber(w.date), minutes: w.minutes })

    const lastDay = dayOf(frame.monday + 6)
    keyDayBefore = filled.workouts.some(
      (w) =>
        w.date === lastDay &&
        (w.kind === 'hard' || w.kind === 'long' || w.kind === 'goal-event')
    )
    strengthDayBefore = filled.workouts.some(
      (w) => w.date === lastDay && w.kind === 'strength'
    )
    restartBefore = days.some(
      (d) =>
        d.interrupted || d.reasons.some((each) => each.code === 'easy-restart')
    )
    if (
      kind === 'loading' &&
      interrupted.length === 0 &&
      days.every((d) => d.n >= startDay) &&
      returnShare === 1
    ) {
      // The level stays the usual one, so less volume never compounds from one Week to the next.
      held = [...held, usualLoad / volume].slice(-RAMP_WINDOW_WEEKS)
      level = Math.max(...held, FLOOR_LOAD)
    }
    if (interrupted.length === 0 && returnShare === 1 && kind !== 'recovery')
      returning = null
    // The load limit counts what was done before the plan; the Week's own load is its Workouts'.
    loads.push(filled.trainingLoad + done)
    for (const sport of ENDURANCE_SPORTS)
      sportLoads[sport].push(
        filled.workouts.reduce(
          (sum, w) =>
            w.kind !== 'goal-event' && w.sport === sport
              ? sum + w.trainingLoad
              : sum,
          doneIn(sport)
        )
      )

    weeks.push({
      frame,
      week: {
        startsOn: dayOf(frame.monday),
        kind,
        ceiling,
        target,
        trainingLoad: filled.trainingLoad,
        minutes: filled.minutes,
        workouts: filled.workouts,
        reasons: [...reasons, ...filled.reasons],
      },
    })
  })

  // A Week is filled before the next one, so strength on its Sunday cannot see a hard or long session or a Goal Event on the next Monday.
  weeks.forEach((entry, i) => {
    const monday = dayOf(entry.frame.monday + 7)
    const next = (weeks[i + 1]?.week.workouts ?? []).filter(
      (w) => w.date === monday
    )
    const long = next.some((w) => w.kind === 'long')
    if (
      !long &&
      !next.some((w) => w.kind === 'hard' || w.kind === 'goal-event')
    )
      return
    entry.week = {
      ...entry.week,
      workouts: entry.week.workouts.map((w) =>
        w.kind === 'strength' && dayNumber(w.date) + 1 === dayNumber(monday)
          ? {
              ...w,
              reasons: w.reasons.flatMap((each) =>
                each.code !== 'strength-away-from-key-days'
                  ? [each]
                  : long
                    ? [reason('strength-before-long-session')]
                    : []
              ),
            }
          : w
      ),
    }
  })

  const phases: Phase[] = []
  for (const { frame, week } of weeks) {
    const last = phases.at(-1)
    const lastFrame = weeks.find((w) => w.week === last?.weeks[0])?.frame
    if (last !== undefined && lastFrame?.phaseNumber === frame.phaseNumber)
      phases[phases.length - 1] = {
        ...last,
        endsOn: dayOf(frame.monday + 6),
        weeks: [...last.weeks, week],
      }
    else
      phases.push({
        kind: frame.phase,
        startsOn: dayOf(frame.monday),
        endsOn: dayOf(frame.monday + 6),
        weeks: [week],
        reasons: frame.phaseReasons,
      })
  }

  return {
    engineVersion: ENGINE_VERSION,
    startsOn: input.startsOn,
    phases,
    tradeOffs,
  }
}
