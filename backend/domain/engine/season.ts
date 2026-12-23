import { byText, dayNumber, mondayOf } from './days'
import type { EnduranceSport, GoalEvent, Priority } from './inputs'
import { type PhaseKind, type Reason, reason, type WeekKind } from './plan'
import {
  BUILD_MOST_WEEKS,
  NO_GOAL_EVENT_WEEKS,
  RECOVERY_WEEK_EVERY,
  recoveryWeeks,
  taperShares,
  taperWeeks,
} from './rules'

/** One Week's place in the season, before it is filled. */
export interface WeekFrame {
  readonly monday: number
  readonly phase: PhaseKind
  readonly kind: WeekKind
  /** The Goal Event this stretch of the season works towards, if any. */
  readonly anchor: GoalEvent | null
  /** How far through its Phase, from 0 to 1, for how much work a hard session holds. */
  readonly progress: number
  /** The share of the training level a taper Week aims for. */
  readonly taperShare: number | null
  /** Each Phase is numbered, so two Phases of the same kind in a row stay apart. */
  readonly phaseNumber: number
  /** Whose turn it is in Build where two Sports share the hard sessions: whether the Anchor's Sport has the VO2max one. */
  readonly anchorVo2max: boolean
  readonly phaseReasons: readonly Reason[]
  readonly reasons: readonly Reason[]
}

export interface Timeline {
  readonly weeks: readonly WeekFrame[]
  readonly tradeOffs: readonly Reason[]
}

const RANK: Readonly<Record<Priority, number>> = { A: 0, B: 1, C: 2 }

/** Soonest first, then by Priority and ID, so the order Goal Events arrive in never changes the plan. */
export const inSeasonOrder = (events: readonly GoalEvent[]): GoalEvent[] =>
  events.toSorted(
    (a, b) =>
      byText(a.date, b.date) ||
      RANK[a.priority] - RANK[b.priority] ||
      byText(a.id, b.id)
  )

/**
 * The Goal Events the season is worked back from: every A, then whichever
 * Goal Events of the next Priority come after the last of those, and so on.
 */
export const anchorsOf = (
  events: readonly GoalEvent[]
): { readonly anchors: GoalEvent[]; readonly reasons: Reason[] } => {
  const anchors = events.filter((event) => event.priority === 'A')
  const reasons: Reason[] = []
  for (;;) {
    const last = anchors.at(-1)?.date ?? ''
    const after = events.filter(
      (event) => event.date > last && !anchors.includes(event)
    )
    if (after.length === 0) break
    const best = Math.min(...after.map((event) => RANK[event.priority]))
    for (const event of after.filter((each) => RANK[each.priority] === best)) {
      anchors.push(event)
      reasons.push(
        reason('anchored-on-lower-priority', {
          goalEvent: event.id,
          priority: event.priority,
        })
      )
    }
  }
  return { anchors: inSeasonOrder(anchors), reasons }
}

/** Of two Anchors in one Week, the one the Week builds towards: by Priority, then date, then Sport, the ID only for a full tie. */
const leadOf = (group: readonly GoalEvent[]): GoalEvent =>
  group.toSorted(
    (a, b) =>
      RANK[a.priority] - RANK[b.priority] ||
      byText(a.date, b.date) ||
      byText(a.sport, b.sport) ||
      byText(a.id, b.id)
  )[0] as GoalEvent

const weekOf = (start: number, date: string): number =>
  (mondayOf(dayNumber(date)) - start) / 7

interface Stretch {
  readonly phase: PhaseKind
  readonly weeks: number
  readonly anchor: GoalEvent | null
  readonly reasons: readonly Reason[]
}

const PEAK_MOST_WEEKS = 2

// Counts the loading Weeks back from the Taper, which a plan drafted again never moves. That plan may have a shorter Peak and a longer Build, so the last two Weeks before the Taper count whatever they are, and so does the Week itself, since time off can make a recovery Week a loading one.
const withTurns = (frames: readonly WeekFrame[]): WeekFrame[] =>
  frames.map((frame, i) => {
    const taper = frames.findIndex((each, j) => j > i && each.phase === 'taper')
    const left = frames
      .slice(i, taper === -1 ? i : taper)
      .filter(
        ({ kind }, j, ahead) =>
          kind === 'loading' || j === 0 || j >= ahead.length - PEAK_MOST_WEEKS
      )
    return { ...frame, anchorVo2max: left.length % 2 === 1 }
  })

const framesOf = (
  start: number,
  stretches: readonly Stretch[],
  loadingWeeksBefore: number
): WeekFrame[] => {
  const frames: WeekFrame[] = []
  // The loading Weeks lived before the plan count, so a Draft made mid-season keeps their rhythm.
  let sinceDown = Math.min(loadingWeeksBefore, RECOVERY_WEEK_EVERY - 1)
  let phaseNumber = 0
  for (const stretch of stretches) {
    if (stretch.weeks <= 0) continue
    phaseNumber += 1
    const taper =
      stretch.phase === 'taper'
        ? taperShares(stretch.weeks).slice(-stretch.weeks)
        : []
    for (let i = 0; i < stretch.weeks; i++) {
      const progress = stretch.weeks === 1 ? 1 : i / (stretch.weeks - 1)
      let kind: WeekKind
      if (stretch.phase === 'base' || stretch.phase === 'build') {
        sinceDown += 1
        kind = sinceDown % RECOVERY_WEEK_EVERY === 0 ? 'recovery' : 'loading'
      } else {
        sinceDown = 0
        kind =
          stretch.phase === 'peak'
            ? 'peak'
            : stretch.phase === 'recovery'
              ? 'after-event'
              : i === stretch.weeks - 1 && stretch.anchor !== null
                ? 'event'
                : 'taper'
      }
      frames.push({
        monday: start + 7 * frames.length,
        phase: stretch.phase,
        kind,
        anchor: stretch.anchor,
        progress:
          kind === 'recovery' || stretch.phase === 'taper'
            ? 0
            : stretch.phase === 'peak'
              ? 1
              : progress,
        taperShare: stretch.phase === 'taper' ? (taper[i] ?? null) : null,
        phaseNumber,
        anchorVo2max: false,
        phaseReasons: stretch.reasons,
        reasons: [],
      })
    }
  }
  return frames
}

/** What decides how two close Anchors share the Weeks between them, the second never outranking the first. */
export type WeighedBy = 'priority' | 'same-sport' | 'other-sport'

/** Why two Anchors whose recovery and taper do not both fit are weighed as they are, or null when they fit. */
const weighedBy = (
  first: GoalEvent,
  second: GoalEvent,
  close: boolean
): WeighedBy | null => {
  if (!close) return null
  if (RANK[first.priority] < RANK[second.priority]) return 'priority'
  return first.sport === second.sport ? 'same-sport' : 'other-sport'
}

/**
 * The recovery Weeks after the first of two Anchors this many Weeks apart. A
 * higher Priority, or the same legs racing again, keeps the whole recovery
 * and the second's taper takes what is left; two equal Goal Events in
 * different Sports keep the week right after the first for recovery and give
 * the rest to the second's taper, since the second Sport can sharpen while
 * the first recovers. No one source settles it: Pfitzinger and Douglas give a
 * marathon two weeks before hard racing, racing again on unrecovered legs is
 * the bigger risk, and easy riding is the usual recovery from a marathon.
 */
const recoveryBetween = (
  by: WeighedBy | null,
  wanted: number,
  wantedTaper: number,
  weeksApart: number
): number =>
  by === 'other-sport'
    ? Math.min(wanted, Math.max(1, weeksApart - wantedTaper))
    : Math.min(wanted, weeksApart)

/** Lays the season out in Phases and Weeks, worked back from each anchor's Goal Event. */
export const timelineOf = (
  startsOn: number,
  events: readonly GoalEvent[],
  sportWithoutEvents: EnduranceSport,
  loadingWeeksBefore = 0
): Timeline & {
  readonly anchorSport: (frame: WeekFrame) => EnduranceSport
} => {
  const start = mondayOf(startsOn)
  const tradeOffs: Reason[] = []
  const { anchors, reasons } = anchorsOf(events)
  tradeOffs.push(...reasons)

  if (anchors.length === 0) {
    tradeOffs.push(reason('no-goal-event', { weeks: NO_GOAL_EVENT_WEEKS }))
    return {
      weeks: framesOf(
        start,
        [
          {
            phase: 'base',
            weeks: NO_GOAL_EVENT_WEEKS,
            anchor: null,
            reasons: [],
          },
        ],
        loadingWeeksBefore
      ),
      tradeOffs,
      anchorSport: () => sportWithoutEvents,
    }
  }

  const groups: GoalEvent[][] = []
  for (const anchor of anchors) {
    const last = groups.at(-1)
    if (
      last?.[0] !== undefined &&
      weekOf(start, last[0].date) === weekOf(start, anchor.date)
    ) {
      last.push(anchor)
      tradeOffs.push(
        reason('a-events-same-week', {
          first: last[0].id,
          second: anchor.id,
        })
      )
    } else groups.push([anchor])
  }

  const stretches: Stretch[] = []
  let cursor = 0
  let previous: GoalEvent | null = null
  for (const group of groups) {
    const anchor = leadOf(group)
    const eventWeek = weekOf(start, anchor.date)
    const wantedTaper = Math.max(...group.map(taperWeeks))
    let cut = false
    if (previous !== null) {
      const weeksApart = eventWeek - cursor + 1
      const wanted = recoveryWeeks(previous)
      const by = weighedBy(previous, anchor, wanted + wantedTaper > weeksApart)
      const weeks = recoveryBetween(by, wanted, wantedTaper, weeksApart)
      if (by !== null)
        tradeOffs.push(
          reason('goal-events-weighed', {
            first: previous.id,
            second: anchor.id,
            daysApart: dayNumber(anchor.date) - dayNumber(previous.date),
            by,
          })
        )
      if (weeks < wanted) {
        cut = true
        tradeOffs.push(
          reason('recovery-cut-short', {
            goalEvent: previous.id,
            weeks,
            wanted,
            for: anchor.id,
          })
        )
      }
      stretches.push({
        phase: 'recovery',
        weeks,
        anchor: previous,
        reasons: [reason('after-goal-event', { goalEvent: previous.id })],
      })
      cursor += weeks
    }
    // Nothing left means the Goal Event is raced in the last Week of the recovery before it.
    const length = eventWeek - cursor + 1
    const taper = Math.min(wantedTaper, length)
    if (taper < wantedTaper) {
      cut = true
      tradeOffs.push(
        reason('taper-cut-short', {
          goalEvent: anchor.id,
          weeks: taper,
          wanted: wantedTaper,
          ...(previous === null ? {} : { for: previous.id }),
        })
      )
    }
    const rest = length - taper
    const peak = rest >= 6 ? PEAK_MOST_WEEKS : rest >= 3 ? 1 : 0
    const build = Math.min(BUILD_MOST_WEEKS, rest - peak)
    const base = rest - peak - build
    const worked = [reason('worked-back-from', { goalEvent: anchor.id })]
    const short =
      rest < 6
        ? [reason('short-preparation', { goalEvent: anchor.id, weeks: length })]
        : []
    if (
      previous !== null &&
      previous.priority === 'A' &&
      anchor.priority === 'A' &&
      (cut || rest < 3)
    )
      tradeOffs.push(
        reason('a-events-compete', {
          first: previous.id,
          second: anchor.id,
          daysApart: dayNumber(anchor.date) - dayNumber(previous.date),
        })
      )
    stretches.push(
      { phase: 'base', weeks: base, anchor, reasons: worked },
      { phase: 'build', weeks: build, anchor, reasons: [...worked, ...short] },
      { phase: 'peak', weeks: peak, anchor, reasons: worked },
      {
        phase: 'taper',
        weeks: taper,
        anchor,
        reasons: [...worked, ...(rest === 0 ? short : [])],
      }
    )
    cursor = eventWeek + 1
    previous = group.at(-1) as GoalEvent
  }
  if (previous !== null)
    stretches.push({
      phase: 'recovery',
      weeks: recoveryWeeks(previous),
      anchor: previous,
      reasons: [reason('after-goal-event', { goalEvent: previous.id })],
    })

  const frames = withTurns(framesOf(start, stretches, loadingWeeksBefore))

  const marked = frames.map((frame) => {
    const inWeek = events.filter(
      (event) =>
        !anchors.includes(event) &&
        mondayOf(dayNumber(event.date)) === frame.monday
    )
    const marks: Reason[] = []
    let kind = frame.kind
    for (const event of inWeek) {
      if (frame.phase === 'recovery')
        tradeOffs.push(
          reason('event-during-recovery', {
            goalEvent: event.id,
            after: frame.anchor?.id ?? '',
          })
        )
      else if (
        event.priority === 'B' &&
        (kind === 'loading' || kind === 'peak' || kind === 'recovery')
      ) {
        kind = 'b-event'
        marks.push(reason('b-event-mini-taper', { goalEvent: event.id }))
      } else if (
        event.priority === 'B' &&
        frame.phase === 'taper' &&
        frame.anchor !== null
      )
        // The higher Goal Event keeps its whole taper, which already eases, so the B gets no lighter Week of its own.
        tradeOffs.push(
          reason('b-event-in-taper', {
            goalEvent: event.id,
            before: frame.anchor.id,
          })
        )
    }
    return { ...frame, kind, reasons: marks }
  })

  return {
    weeks: marked,
    tradeOffs,
    anchorSport: (frame) => frame.anchor?.sport ?? sportWithoutEvents,
  }
}
