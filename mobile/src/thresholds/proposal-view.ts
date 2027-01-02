import type { ThresholdSport } from '@repo/contracts'

import {
  formatDay,
  formatDayOfYear,
  formatLongDay,
  formatPaceOfSpeed,
  formatPower,
} from '@/format/format'
import { sportLabel } from '@/ui/sport'

import { identifyZone } from './describe'
import type { ThresholdProposalRow, ThresholdReminderRow } from './proposals'

type Measure = 'power' | 'pace' | 'heart rate'

const isMeasure = (measure: string): measure is Measure =>
  measure === 'power' || measure === 'pace' || measure === 'heart rate'

/** One Activity behind a Threshold Proposal, and what it says the Threshold is. */
export interface EvidenceLine {
  readonly key: string
  /** The Activity's name, or the Sport when the phone does not hold it. */
  readonly title: string
  /** "Tue 1 Dec", or empty when the phone does not hold it. */
  readonly day: string
  /** "257 W" or "4:32 /km". */
  readonly value: string
  /** How far along the bar reaches, from 0 to 1, on a scale shared with the Threshold now. */
  readonly share: number
  readonly spoken: string
}

/** One Zone's ceiling before and after. */
export interface ZoneLine {
  readonly key: string
  readonly shade: number
  readonly badge: string
  readonly name: string | null
  /** "136 W", or "none" for the top Zone; undefined before a first Threshold. */
  readonly before: string | undefined
  readonly after: string
  readonly spoken: string
}

export interface ThresholdProposalView {
  readonly id: string
  readonly answer: ThresholdProposalRow['answer']
  readonly sport: ThresholdSport
  /** "A new threshold power", or "Your first threshold power". */
  readonly title: string
  /** "Threshold power". */
  readonly label: string
  /** "For your rides". */
  readonly forWhom: string
  /** "See the rides and zones". */
  readonly seeMore: string
  /** Undefined for a first Threshold. */
  readonly was: string | undefined
  readonly now: string
  /** "4 rides since 19 November say your threshold power is higher. TrainWise is fairly sure." */
  readonly why: string
  /** "Every power zone moves up 5 to 12 W." */
  readonly zoneGist: string | undefined
  /** "The top of each zone." */
  readonly zonesCaption: string
  /** "Power zones". */
  readonly zonesTitle: string
  /** "14 rides from tomorrow take their targets from it.", or undefined when none do. */
  readonly plan: string | undefined
  readonly evidence: readonly EvidenceLine[]
  /** Where the Threshold now sits on the evidence's bars, from 0 to 1; undefined for a first one, which has nothing to compare with. */
  readonly currentShare: number | undefined
  readonly zones: readonly ZoneLine[]
  /** "Your threshold power stays 248 W. …", shown once it is declined. */
  readonly kept: string
  /** "Threshold power, was 248 W, now 256 W", for VoiceOver. */
  readonly spoken: string
}

/** What the phone knows of an Activity, to name the evidence. */
export interface KnownActivity {
  readonly id: string
  readonly name: string
  readonly startedAt: Date
}

const LABELS: Readonly<Record<Measure, string>> = {
  power: 'Threshold power',
  pace: 'Threshold pace',
  'heart rate': 'Threshold heart rate',
}

const NOUNS: Readonly<Record<ThresholdSport, [string, string]>> = {
  running: ['run', 'runs'],
  cycling: ['ride', 'rides'],
}

const SETTINGS: Readonly<Record<ThresholdSport, string>> = {
  running: 'running',
  cycling: 'cycling',
}

const counted = (n: number, sport: ThresholdSport) =>
  `${n} ${NOUNS[sport][n === 1 ? 0 : 1]}`

const format = (measure: Measure, value: number): string =>
  measure === 'power'
    ? formatPower(value)
    : measure === 'pace'
      ? formatPaceOfSpeed(value)
      : `${Math.round(value)} bpm`

const spokenValue = (measure: Measure, value: number): string => {
  if (measure === 'power') return `${Math.round(value)} watts`
  if (measure === 'heart rate') return `${Math.round(value)} beats a minute`
  const seconds = Math.round(1000 / value)
  const rest = seconds % 60
  const minutes = `${Math.floor(seconds / 60)} minutes`
  return `${rest === 0 ? minutes : `${minutes} ${rest} seconds`} per kilometre`
}

// A faster pace is a higher speed, so for both a higher value is the harder effort.
const direction = (measure: Measure, current: number, proposed: number) => {
  const up = proposed > current
  if (measure === 'pace') return up ? 'faster' : 'slower'
  return up ? 'higher' : 'lower'
}

const SURE: Readonly<Record<string, string>> = {
  high: 'TrainWise is sure of it.',
  moderate: 'TrainWise is fairly sure.',
}

// How much each Zone moves, in the measure's own unit: watts, or seconds a kilometre.
const zoneGistOf = (
  measure: Exclude<Measure, 'heart rate'>,
  zones: ThresholdProposalRow['zones']
): string | undefined => {
  const moves = zones.flatMap(({ before, after }) =>
    before === null || after === null
      ? []
      : [
          measure === 'power'
            ? Math.round(after) - Math.round(before)
            : Math.round(1000 / before) - Math.round(1000 / after),
        ]
  )
  // A Zone that does not move says nothing of the range, and moves both ways have no one summary.
  const moved = moves.filter((move) => move !== 0)
  if (moved.length === 0) return undefined
  const up = moved.every((move) => move > 0)
  if (!up && moved.some((move) => move > 0)) return undefined
  const sizes = moved.map(Math.abs)
  const least = Math.min(...sizes)
  const most = Math.max(...sizes)
  const by = least === most ? `${most}` : `${least} to ${most}`
  if (measure === 'power')
    return `Every power zone moves ${up ? 'up' : 'down'} ${by} W.`
  return `Every pace zone moves ${by} s/km ${up ? 'faster' : 'slower'}.`
}

/**
 * A Threshold Proposal in words: the value now and the one proposed, the
 * Activities that show it, each Zone before and after, and the Workouts it
 * sets. Undefined for a measure this build cannot show.
 */
export const thresholdProposalView = (
  row: ThresholdProposalRow,
  activities: readonly KnownActivity[],
  today: Date
): ThresholdProposalView | undefined => {
  const { measure, sport, current, proposed } = row
  if (!isMeasure(measure)) return undefined
  const label = LABELS[measure]
  const lower = label.toLowerCase()
  const known = row.evidence.map(({ activityId, estimate }) => ({
    estimate,
    activityId,
    activity: activities.find(({ id }) => id === activityId),
  }))
  const values = [
    current ?? proposed,
    ...row.evidence.map(({ estimate }) => estimate),
  ]
  const least = Math.min(...values)
  const most = Math.max(...values)
  // Room below the lowest value, so the shortest bar still shows.
  const floor = least - Math.max(most - least, Math.abs(most) * 0.01) * 0.5
  const shareOf = (value: number) => (value - floor) / (most - floor || 1)
  const oldest = known.flatMap(({ activity }) =>
    activity === undefined ? [] : [activity.startedAt]
  )
  const since =
    oldest.length === 0
      ? ''
      : ` since ${formatDayOfYear(new Date(Math.min(...oldest.map(Number))), today)}`
  const count = row.evidence.length
  const say = count === 1 ? 'says' : 'say'
  const test = row.evidence.find((each) => each.test === true)
  const tested = known.find(({ activityId }) => activityId === test?.activityId)
  const testDay =
    tested?.activity === undefined
      ? ''
      : ` on ${formatDay(tested.activity.startedAt, today)}`
  const sure = SURE[row.confidence]
  const workouts = row.workoutIds.length
  return {
    id: row.id,
    answer: row.answer,
    sport,
    title: current === null ? `Your first ${lower}` : `A new ${lower}`,
    label,
    forWhom: `For your ${NOUNS[sport][1]}`,
    seeMore: `See the ${NOUNS[sport][1]} and zones`,
    was: current === null ? undefined : format(measure, current),
    now: format(measure, proposed),
    why:
      current === null
        ? `Your threshold test${testDay} puts your ${lower} at ${format(measure, proposed)}. A test done hard is enough on its own.`
        : test === undefined
          ? `${counted(count, sport)}${since} ${say} your ${lower} is ${direction(measure, current, proposed)}.${sure === undefined ? '' : ` ${sure}`}`
          : `Your threshold test${testDay} says your ${lower} is ${direction(measure, current, proposed)}. A test done hard is enough on its own.`,
    zoneGist:
      measure === 'heart rate' || current === null
        ? undefined
        : zoneGistOf(measure, row.zones),
    zonesTitle: measure === 'power' ? 'Power zones' : 'Pace zones',
    zonesCaption:
      measure === 'power'
        ? 'The top of each zone.'
        : 'The fastest of each zone.',
    plan:
      workouts === 0
        ? undefined
        : `${counted(workouts, sport)} from tomorrow ${workouts === 1 ? 'takes its' : 'take their'} targets from it.`,
    evidence: known.map(({ activityId, estimate, activity }) => {
      const title = activity?.name ?? `A ${NOUNS[sport][0]}`
      return {
        key: activityId,
        title,
        day: activity === undefined ? '' : formatDay(activity.startedAt, today),
        value: format(measure, estimate),
        share: shareOf(estimate),
        spoken: `${title}${activity === undefined ? '' : `, ${formatLongDay(activity.startedAt, today)}`}: ${spokenValue(measure, estimate)}`,
      }
    }),
    currentShare: current === null ? undefined : shareOf(current),
    zones: row.zones.map((zone, index) => {
      const { badge, name, spokenName } = identifyZone(zone, index + 1)
      const before =
        current === null
          ? undefined
          : zone.before === null
            ? 'none'
            : format(measure, zone.before)
      const after = zone.after === null ? 'none' : format(measure, zone.after)
      return {
        key: `${index}`,
        shade: index + 1,
        badge,
        name,
        before,
        after,
        spoken:
          zone.after === null || (zone.before === null && current !== null)
            ? `${spokenName}, no top`
            : zone.before === null
              ? `${spokenName}, up to ${spokenValue(measure, zone.after)}`
              : `${spokenName}, from ${spokenValue(measure, zone.before)} to ${spokenValue(measure, zone.after)}`,
      }
    }),
    // TrainWise asks again only once as many new days show it as it took to propose it, three.
    kept:
      current === null
        ? `You still have no ${lower}. TrainWise asks again only after another test.`
        : `Your ${lower} stays ${format(measure, current)}. TrainWise asks again only once 3 more ${NOUNS[sport][1]} or another test show it has moved.`,
    spoken:
      current === null
        ? `${label}, ${spokenValue(measure, proposed)}`
        : `${label}, was ${spokenValue(measure, current)}, now ${spokenValue(measure, proposed)}`,
  }
}

/** Where the Athlete sets a Threshold, by the Provider TrainWise follows. */
const providerName = (provider: string) =>
  provider === 'intervals.icu' ? 'Intervals.icu' : provider

export interface ThresholdReminderView {
  readonly id: string
  /** "Ride threshold power, 248 W → 256 W", or only the new value for a first one. */
  readonly change: string
  /** "Set it to 256 W at Intervals.icu". */
  readonly step: string
  /** "In its cycling settings, where it is called FTP." */
  readonly where: string
  readonly provider: string
  readonly value: string
  /** "Ride threshold power". */
  readonly label: string
}

/** How long the phone reminds the Athlete to set an approved Threshold at the Provider. */
export const REMINDER_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

/** The Threshold the profile holds now for a Sport and measure, in its own unit; undefined when none. */
export type HeldThreshold = (
  sport: ThresholdSport,
  measure: Measure
) => number | null | undefined

/**
 * The approvals still to set at the Provider: each until the Threshold the
 * phone copies from it changes, or for 14 days.
 */
export const thresholdReminders = (
  reminders: readonly ThresholdReminderRow[],
  held: HeldThreshold,
  now: Date
): ThresholdReminderView[] =>
  reminders.flatMap((reminder): ThresholdReminderView[] => {
    const { measure, sport, current, proposed } = reminder
    if (!isMeasure(measure)) return []
    if (now.getTime() - reminder.approvedAt.getTime() > REMINDER_DAYS * DAY_MS)
      return []
    const value = format(measure, proposed)
    // Any change from the value approved against means the Athlete set it at the Provider.
    // Compared as shown, since a pace set in minutes a kilometre never matches a speed exactly.
    const set = held(sport, measure)
    if (
      set != null &&
      (current === null || format(measure, set) !== format(measure, current))
    )
      return []
    const label = `${sportLabel[sport]} ${LABELS[measure].toLowerCase()}`
    const provider = providerName(reminder.provider)
    return [
      {
        id: reminder.proposalId,
        change: `${label}, ${current === null ? '' : `${format(measure, current)} → `}${value}`,
        step: `Set it to ${value} at ${provider}`,
        // Intervals.icu's own word for threshold power, said once so the Athlete finds the field.
        where:
          measure === 'power'
            ? `In its ${SETTINGS[sport]} settings, where it is called FTP.`
            : measure === 'heart rate'
              ? `In its ${SETTINGS[sport]} settings, where it is called LTHR.`
              : `In its ${SETTINGS[sport]} settings.`,
        provider,
        value,
        label,
      },
    ]
  })

/** What TrainWise last said of the Athlete's Intervals.icu Connection, live or remembered by the phone. */
export type ConnectionStatus =
  | 'checking'
  | 'unknown'
  | 'connected'
  | 'lost'
  | 'not connected'

/**
 * Whether approving leaves the Athlete a step at Intervals.icu. Only a
 * Synthetic Athlete has no Intervals.icu; with no answer yet, the phone's
 * last one says, and a real Athlete never stays on Home unconnected, so a
 * remembered `not connected` is a Synthetic Athlete too.
 */
export const leavesStepAtIntervals = (
  live:
    | { readonly status: Exclude<ConnectionStatus, 'not connected'> }
    | { readonly status: 'not connected'; readonly required: boolean },
  remembered: Exclude<ConnectionStatus, 'checking' | 'unknown'> | undefined
): boolean => {
  if (live.status === 'not connected') return live.required
  if (live.status === 'checking' || live.status === 'unknown')
    return remembered !== 'not connected'
  return true
}
