import { z } from 'zod'

import { Restriction } from './interruptions'

/** Where it hurts, from a closed list: TrainWise asks where, never what it is. */
export const PainArea = z.enum([
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
  'back',
  'upper-body',
  'chest',
])

export type PainArea = z.infer<typeof PainArea>

export const PainSeverity = z.enum(['mild', 'moderate', 'severe'])

export type PainSeverity = z.infer<typeof PainSeverity>

/**
 * The payload of `reportPain`: what the Athlete says hurts, in closed
 * choices and no words of their own, since it is health data. The API takes
 * the day from when the Command was made, in the Athlete's time zone.
 */
export const ReportPain = z.object({
  /** A UUIDv7, made on the phone. */
  id: z.uuid(),
  area: PainArea,
  severity: PainSeverity,
  /** Whether it changes how they move, such as a limp. */
  changesMovement: z.boolean(),
})

export type ReportPain = z.infer<typeof ReportPain>

/** A Pain Report as an Update sends it to the phone: the payload and the Athlete's own day it was made. */
export const PainReport = ReportPain.extend({
  /** YYYY-MM-DD, in the Athlete's time zone. */
  reportedOn: z.iso.date(),
})

export type PainReport = z.infer<typeof PainReport>

/** What one Pain Report limits from its own day, carrying on an earlier one's stricter Restriction, and whether to see a professional. */
export interface PainEasing {
  readonly pain: string
  readonly restriction: Restriction
  readonly from: string
  readonly until: string
  readonly seeAProfessional: boolean
  /** The earlier Pain Report whose stricter Restriction this one carries on. */
  readonly lengthens: string | null
}

/** Where running loads what hurts, so moderate pain there rules running out. */
const RUNNING_LOADS: ReadonlySet<PainArea> = new Set([
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
])

const DAYS: Readonly<Record<PainSeverity, number>> = {
  mild: 3,
  moderate: 5,
  severe: 7,
}

/** Pain reported again this many days after it began, each report at most this many days after the one before, stops training. */
const PERSISTS_DAYS = 7

const STRICTNESS: readonly Restriction[] = [
  'easy-only',
  'no-running',
  'easy-cycling-only',
  'no-training',
]

/** How strict a Restriction is, higher for stricter, so the stricter of two wins. */
export const strictness = (restriction: Restriction) =>
  STRICTNESS.indexOf(restriction)

const DAY_MS = 24 * 60 * 60 * 1000

const dayNumber = (day: string) =>
  Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS)

const dayOf = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10)

const ownRestriction = ({
  area,
  severity,
  changesMovement,
}: PainReport): Restriction => {
  if (severity === 'severe' || changesMovement || area === 'chest')
    return 'no-training'
  if (severity === 'moderate' && RUNNING_LOADS.has(area)) return 'no-running'
  return 'easy-only'
}

/**
 * The Training Engine's rule for Pain Reports, oldest first, copied so the
 * phone can say what to do with no signal, since the engine may not import
 * this package; the engine's spec fails if the two ever differ. Pain reported
 * again while an earlier Restriction runs carries the stricter one on, and
 * pain reported for a week stops training.
 */
export const painEasings = (reports: readonly PainReport[]): PainEasing[] => {
  const easings: PainEasing[] = []
  let began = 0
  let last = Number.NEGATIVE_INFINITY
  // Hermes has no toSorted, so a copy is sorted in place.
  const ordered = [...reports]
  ordered.sort((a, b) =>
    a.reportedOn === b.reportedOn
      ? a.id < b.id
        ? -1
        : 1
      : a.reportedOn < b.reportedOn
        ? -1
        : 1
  )
  for (const report of ordered) {
    const n = dayNumber(report.reportedOn)
    const ongoing = easings.filter(
      (each) => dayNumber(each.from) <= n && n <= dayNumber(each.until)
    )
    if (n - last > PERSISTS_DAYS) began = n
    last = n
    const own =
      n - began >= PERSISTS_DAYS ? 'no-training' : ownRestriction(report)
    const strictest = ongoing.reduce<PainEasing | undefined>(
      (most, each) =>
        most === undefined ||
        strictness(each.restriction) > strictness(most.restriction)
          ? each
          : most,
      undefined
    )
    const carried =
      strictest !== undefined &&
      strictness(strictest.restriction) > strictness(own)
        ? strictest
        : null
    const restriction = carried?.restriction ?? own
    const stopping = restriction === 'no-training'
    easings.push({
      pain: report.id,
      restriction,
      from: report.reportedOn,
      until: dayOf(n + (stopping ? DAYS.severe : DAYS[report.severity]) - 1),
      seeAProfessional: stopping,
      lengthens: carried?.pain ?? null,
    })
  }
  return easings
}
