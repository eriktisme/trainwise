import type { Pacing } from '@repo/contracts'

import { formatPace } from '@/format/format'

export interface PacingStat {
  readonly label: string
  readonly value: string
}

export interface PacingZone {
  /** The Zone counted from 1, which sets the chip's shade. */
  readonly zone: number
  /** "Your pace Zone 3". */
  readonly words: string
}

export interface PacingRow {
  readonly key: string
  /** "5 km" or "Hours 3 to 5". */
  readonly label: string
  /** "26:04", or a ride's "200 W · 148 bpm". */
  readonly value: string
  readonly zone: number | null
  /** The whole row as VoiceOver reads it, in order. */
  readonly spoken: string
}

export interface PacingView {
  readonly key: string
  /** The Target it is for, such as "Minimum 1:50:00", as the switch between them reads. */
  readonly tab: string
  readonly stats: readonly PacingStat[]
  readonly zone: PacingZone | undefined
  readonly notes: readonly string[]
  readonly table:
    | {
        readonly label: string
        readonly columns: readonly [string, string]
        readonly rows: readonly PacingRow[]
      }
    | undefined
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A race clock: "1:50:00", or "48:30" under an hour. */
export const raceClock = (seconds: number): string => {
  const whole = Math.round(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = whole % 60
  return hours === 0
    ? `${minutes}:${pad(rest)}`
    : `${hours}:${pad(minutes)}:${pad(rest)}`
}

// "5 km", or "21.1 km" for a distance that is not whole.
const kilometres = (meters: number) => {
  const km = meters / 1000
  return `${Number.isInteger(km) ? km : km.toFixed(1)} km`
}

const ZONE_KINDS: Readonly<Record<string, string>> = {
  pace: 'pace',
  power: 'power',
  'heart-rate': 'heart rate',
}

const zoneWords = (zone: number, kind: string | null) => {
  const named = kind === null ? undefined : ZONE_KINDS[kind]
  return named === undefined ? `Zone ${zone}` : `Your ${named} Zone ${zone}`
}

const TARGETS: Readonly<Record<string, string>> = {
  minimum: 'Minimum',
  stretch: 'Stretch',
}

const targetName = (target: string) =>
  TARGETS[target] ?? target.charAt(0).toUpperCase() + target.slice(1)

const bpm = (n: number) => `${n} bpm`

const finishStat = (pacing: Pacing): PacingStat[] =>
  pacing.finishSeconds === null
    ? []
    : [
        {
          label: pacing.by === 'finishing' ? 'Finish, about' : 'Finish',
          value: raceClock(pacing.finishSeconds),
        },
      ]

const running = (pacing: Pacing): PacingView => {
  const { secondsPerKm, heartRate, zone, zoneKind, splits } = pacing
  const stats: PacingStat[] = [
    ...(secondsPerKm === null
      ? []
      : [{ label: 'Steady pace', value: formatPace(secondsPerKm) }]),
    ...finishStat(pacing),
    ...(heartRate === null
      ? []
      : [
          {
            label: 'Heart rate',
            value: `${heartRate.low} to ${bpm(heartRate.high)}`,
          },
        ]),
  ]
  const notes =
    secondsPerKm === null && heartRate === null
      ? [
          'Run by feel: TrainWise has no threshold pace or heart rate for you yet. Start steady, and hold back in the first part.',
        ]
      : secondsPerKm === null
        ? [
            'Paced by heart rate, since TrainWise has no threshold pace for you yet.',
          ]
        : pacing.by === 'finishing'
          ? [
              'Built for finishing: the pace of your easy and long runs, held from start to finish.',
            ]
          : [
              'Even pace from start to finish is the best plan for a run this long.',
            ]
  return {
    key: `${pacing.sport}-${pacing.target}`,
    tab: tabOf(pacing),
    stats,
    zone:
      zone === null ? undefined : { zone, words: zoneWords(zone, zoneKind) },
    notes,
    table:
      splits.length === 0
        ? undefined
        : {
            label: 'Splits',
            columns: ['Distance', 'Time'],
            rows: splits.map(({ meters, seconds }, at) => {
              const label =
                at === splits.length - 1
                  ? `Finish, ${kilometres(meters)}`
                  : kilometres(meters)
              const value = raceClock(seconds)
              return {
                key: String(meters),
                label,
                value,
                zone: null,
                spoken: `${label}, ${value}`,
              }
            }),
          },
  }
}

const hoursLabel = (from: number, to: number) =>
  from === to ? `Hour ${from}` : `Hours ${from} to ${to}`

const cycling = (pacing: Pacing): PacingView => {
  const capped = pacing.hours.filter(
    ({ power, heartRate }) => power !== null || heartRate !== null
  )
  const notes = [
    capped.length === 0
      ? 'Ride by feel: TrainWise has no threshold power or heart rate for you yet. Start steady, and hold back in the first hours.'
      : 'Hold the first hours back, then keep under the cap for the rest.',
    ...(pacing.beyondMinimumBand
      ? [
          'This Target is short enough to ride in a harder band than your minimum, so its caps are higher.',
        ]
      : []),
  ]
  return {
    key: `${pacing.sport}-${pacing.target}`,
    tab: tabOf(pacing),
    stats: finishStat(pacing),
    zone: undefined,
    notes,
    table:
      capped.length === 0
        ? undefined
        : {
            label: 'Most effort each hour',
            columns: ['Hours', 'At most'],
            rows: capped.map(
              ({ fromHour, toHour, power, heartRate, zone, zoneKind }) => {
                const label = hoursLabel(fromHour, toHour)
                const value = [
                  power === null ? null : `${power} W`,
                  heartRate === null ? null : bpm(heartRate),
                ]
                  .filter((part) => part !== null)
                  .join(' · ')
                return {
                  key: `${fromHour}-${toHour}`,
                  label,
                  value,
                  zone,
                  spoken: [
                    label,
                    `at most ${value}`,
                    zone === null ? null : zoneWords(zone, zoneKind),
                  ]
                    .filter((part) => part !== null)
                    .join(', '),
                }
              }
            ),
          },
  }
}

const tabOf = (pacing: Pacing) =>
  pacing.by === 'target-time' && pacing.finishSeconds !== null
    ? `${targetName(pacing.target)} ${raceClock(pacing.finishSeconds)}`
    : targetName(pacing.target)

/** How to show one Pacing Plan, or undefined for a Sport this app does not know. */
export const describePacing = (pacing: Pacing): PacingView | undefined => {
  if (pacing.sport === 'running') return running(pacing)
  if (pacing.sport === 'cycling') return cycling(pacing)
  return undefined
}
