import type { ThresholdSport, Zone } from '@repo/contracts'

import {
  formatHeartRate,
  formatPace,
  formatPaceOfSpeed,
  formatPaceRange,
  formatPower,
} from '@/format/format'
import { sportLabel } from '@/ui/sport'

/** The parts of a Sport's Thresholds that describing them needs. */
export interface SportValues {
  readonly sport: ThresholdSport
  /** Metres per second. */
  readonly thresholdPace: number | null
  readonly thresholdPower: number | null
  readonly thresholdHeartRate: number | null
  readonly maxHeartRate: number | null
  readonly paceZones: readonly Zone[]
  readonly powerZones: readonly Zone[]
  readonly heartRateZones: readonly Zone[]
  readonly setAt: Date | null
}

export interface ZoneBand {
  /** Its place, numbered from 1, easiest first, which sets its shade. */
  readonly shade: number
  /** What its chip says: "Z5a" for one Intervals.icu names "Zone 5a", or else its place, such as "Z1". */
  readonly badge: string
  /** The name beside the chip, or null when the chip already says it. */
  readonly name: string | null
  /** The name VoiceOver reads, once, such as "Zone 1, Recovery" or "Zone 5a". */
  readonly spokenName: string
  /**
   * The band's ends in whole units: watts, beats per minute, or seconds per
   * kilometre, where `from` is the slower end. Null for an open end.
   */
  readonly from: number | null
  readonly to: number | null
  /** Such as "137–186 W". */
  readonly range: string
  /** Such as "137 to 186 watts". */
  readonly spokenRange: string
}

type Kind = 'pace' | 'power' | 'heart rate'

// Intervals.icu's own names such as "Zone 5a" say which zone it is better than its place does.
const NAMED_ZONE = /^zone\s*(\w+)$/i

/** What a zone's chip says, the name beside it and the name VoiceOver reads, from Intervals.icu's name or its place. */
export const identifyZone = (zone: Pick<Zone, 'name'>, place: number) => {
  const named = zone.name?.trim() ? zone.name.trim() : null
  const own = named === null ? undefined : NAMED_ZONE.exec(named)?.[1]
  if (own !== undefined)
    return { badge: `Z${own}`, name: null, spokenName: `Zone ${own}` }
  return {
    badge: `Z${place}`,
    name: named,
    spokenName: named === null ? `Zone ${place}` : `Zone ${place}, ${named}`,
  }
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`

const minutesAndSeconds = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest === 0
    ? plural(minutes, 'minute')
    : `${plural(minutes, 'minute')} ${plural(rest, 'second')}`
}

const describeBand = (
  kind: Kind,
  from: number | null,
  to: number | null
): { readonly range: string; readonly spokenRange: string } => {
  if (kind === 'pace') {
    // A faster pace is fewer seconds, so the fast end, `to`, comes first.
    if (from === null && to === null)
      return { range: 'any pace', spokenRange: 'any pace' }
    if (from === null)
      return {
        range: `${formatPace(to ?? 0)} and slower`,
        spokenRange: `${minutesAndSeconds(to ?? 0)} per kilometre and slower`,
      }
    if (to === null)
      return {
        range: `${formatPace(from)} and faster`,
        spokenRange: `${minutesAndSeconds(from)} per kilometre and faster`,
      }
    return {
      range: formatPaceRange(to, from),
      spokenRange: `${minutesAndSeconds(to)} to ${minutesAndSeconds(from)} per kilometre`,
    }
  }
  const [short, spoken] =
    kind === 'power' ? ['W', 'watts'] : ['bpm', 'beats per minute']
  if (from === null && to === null)
    return { range: `any ${kind}`, spokenRange: `any ${kind}` }
  if (from === null)
    return {
      range: `up to ${to} ${short}`,
      spokenRange: `up to ${to} ${spoken}`,
    }
  if (to === null)
    return {
      range: `${from} ${short} and up`,
      spokenRange: `${from} ${spoken} and up`,
    }
  return {
    range: `${from}–${to} ${short}`,
    spokenRange: `${from} to ${to} ${spoken}`,
  }
}

/*
 * Intervals.icu sets each zone by its top, which belongs to it, so the next
 * zone starts one whole unit past it: one watt or beat higher, or one second
 * a kilometre faster. `top` turns a ceiling into that whole unit. Reasoned,
 * not documented: the nearest source is a forum answer calling 144 bpm "the
 * top of Z2".
 */
const bands = (
  kind: Kind,
  zones: readonly Zone[],
  top: (ceiling: number) => number
): ZoneBand[] => {
  const tops = zones.map((zone) => (zone.upTo === null ? null : top(zone.upTo)))
  const step = kind === 'pace' ? -1 : 1
  return zones.map((zone, index) => {
    const below = index === 0 ? null : (tops[index - 1] ?? null)
    const from = below === null ? null : below + step
    const to = tops[index] ?? null
    return {
      shade: index + 1,
      ...identifyZone(zone, index + 1),
      from,
      to,
      ...describeBand(kind, from, to),
    }
  })
}

/**
 * The zones a Sport is trained in, with the band each covers: pace for
 * running and power for cycling, worked out from the Threshold as
 * Intervals.icu sets them. None when the Threshold is missing.
 */
export const zoneBandsOf = (sport: SportValues): ZoneBand[] => {
  if (sport.sport === 'running') {
    const threshold = sport.thresholdPace
    if (threshold === null) return []
    return bands('pace', sport.paceZones, (percent) =>
      Math.round(1000 / ((threshold * percent) / 100))
    )
  }
  const threshold = sport.thresholdPower
  if (threshold === null) return []
  return bands('power', sport.powerZones, (percent) =>
    Math.round((threshold * percent) / 100)
  )
}

/** The heart rate zones of a Sport, in beats per minute, as Intervals.icu sets them. */
export const heartRateBandsOf = (sport: SportValues): ZoneBand[] =>
  bands('heart rate', sport.heartRateZones, Math.round)

export interface ThresholdLine {
  readonly key: string
  readonly sport: ThresholdSport
  /** Such as "Threshold pace". */
  readonly label: string
  readonly value: string
}

/** A Sport's Thresholds as the profile's tiles show them, leaving out any Intervals.icu does not have. */
export const thresholdLinesOf = (sport: SportValues): ThresholdLine[] => {
  const lines: ThresholdLine[] = []
  const add = (key: string, label: string, value: string | undefined) => {
    if (value !== undefined)
      lines.push({
        key: `${sport.sport}-${key}`,
        sport: sport.sport,
        label,
        value,
      })
  }
  if (sport.sport === 'running')
    add(
      'pace',
      'Threshold pace',
      sport.thresholdPace === null
        ? undefined
        : formatPaceOfSpeed(sport.thresholdPace)
    )
  else
    add(
      'power',
      'Threshold power',
      sport.thresholdPower === null
        ? undefined
        : formatPower(sport.thresholdPower)
    )
  add(
    'heart-rate',
    'Threshold heart rate',
    sport.thresholdHeartRate === null
      ? undefined
      : formatHeartRate(sport.thresholdHeartRate)
  )
  add(
    'max-heart-rate',
    'Max heart rate',
    sport.maxHeartRate === null
      ? undefined
      : formatHeartRate(sport.maxHeartRate)
  )
  return lines
}

/**
 * The Thresholds to check after connecting, as setup lists them: each
 * Sport's pace or power, then each one's threshold heart rate.
 */
export const thresholdsToCheck = (
  sports: readonly SportValues[]
): ThresholdLine[] => {
  const lines = sports.flatMap((sport) =>
    thresholdLinesOf(sport)
      .filter((line) => !line.key.endsWith('max-heart-rate'))
      .map((line) => ({
        ...line,
        label: `${sportLabel[sport.sport]} ${line.label.toLowerCase()}`,
      }))
  )
  const isHeartRate = (line: ThresholdLine) => line.key.endsWith('-heart-rate')
  return [
    ...lines.filter((line) => !isHeartRate(line)),
    ...lines.filter(isHeartRate),
  ]
}
