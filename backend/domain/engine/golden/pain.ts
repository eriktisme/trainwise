import {
  easePain,
  type PainArea,
  type PainReport,
  type PainSeverity,
  type PlanInput,
  planSeason,
} from '@/domain/engine'

import { reasonsText, workoutText } from '../render'
import { SCENARIOS } from './scenarios'

const AREAS: readonly PainArea[] = [
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
  'back',
  'upper-body',
  'chest',
]

const SEVERITIES: readonly PainSeverity[] = ['mild', 'moderate', 'severe']

const report = (
  id: string,
  reportedOn: string,
  area: PainArea,
  severity: PainSeverity,
  changesMovement = false
): PainReport => ({ id, reportedOn, area, severity, changesMovement })

/** Each case reports its last Pain Report on its own day, after the earlier ones. */
export const PAIN_CASES: readonly {
  readonly name: string
  readonly reports: readonly PainReport[]
}[] = [
  ...AREAS.flatMap((area) =>
    SEVERITIES.map((severity) => ({
      name: `${area} ${severity}`,
      reports: [report('pain', '2027-01-05', area, severity)],
    }))
  ),
  {
    name: 'knee mild that changes how they move',
    reports: [report('pain', '2027-01-05', 'knee', 'mild', true)],
  },
  {
    name: 'knee moderate, then mild three days later',
    reports: [
      report('first', '2027-01-05', 'knee', 'moderate'),
      report('pain', '2027-01-08', 'knee', 'mild'),
    ],
  },
  {
    name: 'back mild, reported again for a week',
    reports: [
      report('first', '2027-01-05', 'back', 'mild'),
      report('second', '2027-01-07', 'back', 'mild'),
      report('third', '2027-01-09', 'back', 'mild'),
      report('fourth', '2027-01-11', 'back', 'mild'),
      report('pain', '2027-01-12', 'back', 'mild'),
    ],
  },
]

// The two-event Athlete's season, a week into Base, with a hard run and strength on the Wednesday.
const base = SCENARIOS['two-event'] as PlanInput
const plan = planSeason(base)

/** Each case's Restriction and the Proposal that eases it, as text, for the golden file. */
export const renderPainCases = (): string =>
  PAIN_CASES.map(({ name, reports }) => {
    const today = reports.at(-1)?.reportedOn ?? base.startsOn
    const eased = easePain({ ...base, painReports: reports }, plan, 'pain', {
      date: today,
      begun: false,
    })
    if (eased === null) return `${name}: not eased`
    return [
      `${name}, reported ${today}`,
      `  ${reasonsText(eased.reasons)}`,
      ...eased.changes.flatMap(({ before, after }) => [
        `  - ${workoutText(before).trim()}`,
        `  + ${after === null ? 'removed' : workoutText(after).trim()}`,
      ]),
    ].join('\n')
  }).join('\n\n') + '\n'
