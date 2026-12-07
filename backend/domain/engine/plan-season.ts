import { type DayRule, dayRule } from './calendar'
import { dayNumber, dayOf, mondayOf } from './days'
import type { EnduranceSport, PlanInput } from './inputs'
import type { Phase, Reason, SeasonPlan, Week } from './plan'
import { reason } from './plan'
import {
  AFTER_RECOVERY_LEVEL,
  FLOOR_LOAD,
  hardSessionsWanted,
  hardTemplatesOf,
  OTHER_SHARE_WITH_EVENT,
  OTHER_SHARE_WITHOUT_EVENT,
  RAMP_CAP,
  RAMP_WINDOW_WEEKS,
  restartFactor,
  strengthFor,
  WEEK_SHARE,
} from './rules'
import { inSeasonOrder, timelineOf, type WeekFrame } from './season'
import type { TemplateName } from './templates'
import { ENGINE_VERSION } from './version'
import { fillWeek } from './week'

const ENDURANCE: readonly EnduranceSport[] = ['running', 'cycling']

/** The Training Load of each of the four Weeks before the plan, oldest first. */
export const historyLoads = (input: PlanInput): number[] => {
  const start = mondayOf(dayNumber(input.startsOn))
  return Array.from({ length: RAMP_WINDOW_WEEKS }, (_, i) => {
    const monday = start - 7 * (RAMP_WINDOW_WEEKS - i)
    return Math.round(
      input.recentActivities
        .filter((each) => {
          const n = dayNumber(each.on)
          return n >= monday && n < monday + 7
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

const sportsOf = (input: PlanInput, start: number): EnduranceSport[] =>
  ENDURANCE.filter(
    (sport) =>
      input.goalEvents.some(
        (event) => event.sport === sport && dayNumber(event.date) >= start
      ) ||
      input.recentActivities.some(
        (each) => each.sport === sport && dayNumber(each.on) < start
      )
  )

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
  input: PlanInput
): Partial<Record<EnduranceSport, number>> => {
  if (!sports.includes(anchorSport) || sports.length === 1)
    return Object.fromEntries(sports.map((sport) => [sport, 1]))
  const other = sports.find((sport) => sport !== anchorSport) as EnduranceSport
  const otherShare = input.goalEvents.some((event) => event.sport === other)
    ? OTHER_SHARE_WITH_EVENT
    : OTHER_SHARE_WITHOUT_EVENT
  return { [anchorSport]: 1 - otherShare, [other]: otherShare }
}

const hardTemplatesFor = (
  frame: WeekFrame,
  anchorSport: EnduranceSport,
  sports: readonly EnduranceSport[],
  wanted: number
): TemplateName[] => {
  const ordered = [
    anchorSport,
    ...sports.filter((sport) => sport !== anchorSport),
  ].filter((sport) => sports.includes(sport))
  const lists = ordered.map((sport) =>
    hardTemplatesOf(sport, frame.phase, frame.anchor)
  )
  const picked: TemplateName[] = []
  for (let round = 0; picked.length < wanted && round < 4; round++)
    for (const list of lists) {
      const name = list[round % list.length]
      if (name !== undefined && picked.length < wanted) picked.push(name)
    }
  return picked
}

/**
 * The Season Plan for these inputs. Pure: the same inputs and engine version
 * always give the same plan, whatever order the lists arrive in.
 */
export const planSeason = (input: PlanInput): SeasonPlan => {
  const startDay = dayNumber(input.startsOn)
  const tradeOffs: Reason[] = []
  const goalEvents = inSeasonOrder(input.goalEvents)
  for (const event of goalEvents)
    if (dayNumber(event.date) < startDay)
      tradeOffs.push(reason('goal-event-in-the-past', { goalEvent: event.id }))
  const ahead = goalEvents.filter((event) => dayNumber(event.date) >= startDay)
  const interruptions = input.interruptions.toSorted(
    (a, b) => a.startsOn.localeCompare(b.startsOn) || a.id.localeCompare(b.id)
  )
  for (const each of interruptions)
    if (each.endsOn === null)
      tradeOffs.push(
        reason('until-cleared', { interruption: each.id, from: each.startsOn })
      )

  const sports = sportsOf(input, startDay)
  if (sports.length === 0) tradeOffs.push(reason('no-sport-known'))
  const timeline = timelineOf(startDay, ahead, busiestSport(input, sports))
  tradeOffs.push(...timeline.tradeOffs)

  const calendar = {
    startsOn: startDay,
    availability: input.availability,
    interruptions,
    goalEvents: ahead,
    sports,
  }
  const hours = input.availability.hoursPerWeek
  const preferredCount = input.availability.preferredDays.length

  const history = historyLoads(input)
  const loads = [...history]
  const historyAverage = Math.round(
    history.reduce((sum, load) => sum + load, 0) / history.length
  )
  let level = Math.max(historyAverage, FLOOR_LOAD)
  let preLevel = level
  let daysOff = 0
  let busiestBefore = 0
  let hardDayBefore = false
  let interruptedBefore = 0
  const weeks: { frame: WeekFrame; week: Week }[] = []

  timeline.weeks.forEach((frame, index) => {
    const days: DayRule[] = Array.from({ length: 7 }, (_, i) =>
      dayRule(calendar, frame.monday + i)
    )
    const reasons: Reason[] = [...frame.reasons]
    // Time off already rested the Athlete, so a recovery Week straight after it is not needed.
    const rested = frame.kind === 'recovery' && interruptedBefore >= 4
    const kind = rested ? 'loading' : frame.kind
    if (rested)
      reasons.push(reason('rest-already-taken', { days: interruptedBefore }))
    if (index === 0)
      reasons.push(
        historyAverage >= FLOOR_LOAD
          ? reason('started-from-history', { weeklyLoad: historyAverage })
          : reason('no-recent-training', { weeklyLoad: historyAverage })
      )
    const busiest = Math.max(0, ...loads.slice(-RAMP_WINDOW_WEEKS))
    let ceiling = ceilingAfter(loads)

    const interrupted = days.filter((d) => d.interrupted && d.n >= startDay)
    if (interrupted.length > 0) {
      if (daysOff === 0) {
        preLevel = level
        busiestBefore = busiest
      }
      daysOff += interrupted.length
      level = preLevel * restartFactor(daysOff)
      reasons.push(reason('interruption', { days: interrupted.length }))
    } else if (daysOff > 0) {
      const cap = Math.floor(busiestBefore * restartFactor(daysOff))
      if (cap < ceiling) {
        ceiling = Math.max(cap, 0)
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
    if (previousFrame?.kind === 'after-event' && frame.kind !== 'after-event')
      level *= AFTER_RECOVERY_LEVEL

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

    const usable = days.filter((d) => d.n >= startDay && !d.off).length / 7
    const wish = level * share * usable
    const target = Math.floor(Math.min(wish, ceiling))
    if (wish > ceiling)
      reasons.push(reason('ramp-capped', { ceiling, busiest }))

    const anchorSport = timeline.anchorSport(frame)
    const eventsInWeek = days.flatMap((d) => d.events)
    const racesInWeek = eventsInWeek.filter(
      (event) => event.priority === 'C' && event.id !== frame.anchor?.id
    ).length
    const wanted = Math.max(
      0,
      hardSessionsWanted(frame.phase, kind, hours) - racesInWeek
    )
    const usablePreferred = days.filter((d) => d.slots > 0).length
    const filled = fillWeek({
      days,
      anchorSport,
      shares: sharesFor(anchorSport, sports, input),
      anchor: frame.anchor,
      longSessions: kind !== 'event' && kind !== 'after-event',
      hardTemplates: hardTemplatesFor(frame, anchorSport, sports, wanted),
      strength: input.availability.gymAccess
        ? strengthFor(frame.phase, kind)
        : null,
      progress: frame.progress,
      target,
      ceiling,
      mostMinutes: Math.floor(
        (hours * 60 * Math.min(usablePreferred, preferredCount)) /
          Math.max(1, preferredCount)
      ),
      hardDayBefore,
      thresholds: input.thresholds,
    })

    const lastDay = dayOf(frame.monday + 6)
    hardDayBefore = filled.workouts.some(
      (w) =>
        w.date === lastDay && (w.kind === 'hard' || w.kind === 'goal-event')
    )
    interruptedBefore = interrupted.length
    if (
      kind === 'loading' &&
      interrupted.length === 0 &&
      days.every((d) => d.n >= startDay)
    )
      level = Math.max(filled.trainingLoad, FLOOR_LOAD)
    loads.push(filled.trainingLoad)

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
