import {
  heldSeasonPlans,
  SEASON_PLAN_FORMAT,
  SEASON_PLAN_FORMAT_KNOWN_PARAMETER,
  SEASON_PLAN_FORMAT_PARAMETER,
  type SeasonPlans,
  type SeasonPlanVersion,
} from '@repo/contracts'
import { and, eq, inArray, isNotNull } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

import { ownChangesIn, withExerciseChanges } from '@/strength/overlay'

import { dayOf } from './days'
import { approving } from './kept-days'

export type PlanRow = typeof schema.seasonPlanVersions.$inferSelect

// With the Athlete's own exercise changes, which the current Season Plan shows made.
export const SEASON_PLAN_TABLES = [
  schema.seasonPlanVersions,
  schema.exerciseChanges,
]

export const MISSED_TABLES = [schema.missedWorkouts]

/** The Workouts TrainWise marked missed, by ID, with how it answered each. */
export const readMissed = (db: PhoneDatabase) =>
  new Map(
    db
      .select()
      .from(schema.missedWorkouts)
      .all()
      .map(({ workoutId, reasons }) => [workoutId, reasons])
  )

const toRow = (version: SeasonPlanVersion, approved: boolean): PlanRow => ({
  id: version.id,
  basedOnId: version.basedOnId,
  draftedAt: new Date(version.draftedAt),
  approved,
  approvedAt: version.approvedAt === null ? null : new Date(version.approvedAt),
  startsOn: version.startsOn,
  phases: version.phases,
  exerciseLists: version.exerciseLists ?? [],
  steps: version.steps ?? [],
  targets: version.targets ?? [],
  reasons: version.reasons ?? [],
  tradeOffs: version.tradeOffs ?? [],
  changes: version.changes ?? [],
  // A format newer than this build's arrives with fields its schema dropped, so it counts as what this build keeps.
  format:
    version.format === undefined
      ? null
      : Math.min(version.format, SEASON_PLAN_FORMAT),
})

// A Version never changes, so its ID, approval and format say whether the phone already holds it.
const keyOf = ({
  id,
  approvedAt,
  format,
}: Pick<PlanRow, 'id' | 'approvedAt' | 'format'>) =>
  `${id}:${approvedAt?.getTime() ?? ''}:${format ?? ''}`

/** Replaces both copies with an Update page's current Season Plan and Draft, unless the phone already holds those. */
export const replaceSeasonPlans = (
  tx: PhoneDatabase,
  { current, draft }: SeasonPlans
): void => {
  const rows = [
    ...(current === null ? [] : [toRow(current, true)]),
    ...(draft === null ? [] : [toRow(draft, false)]),
  ]
  const held = tx
    .select({
      id: schema.confirmedSeasonPlanVersions.id,
      approvedAt: schema.confirmedSeasonPlanVersions.approvedAt,
      reasons: schema.confirmedSeasonPlanVersions.reasons,
      format: schema.confirmedSeasonPlanVersions.format,
    })
    .from(schema.confirmedSeasonPlanVersions)
    .all()
  // Hermes has no toSorted, so copies are sorted in place.
  const heldKeys = held.map(keyOf)
  heldKeys.sort()
  const newKeys = rows.map(keyOf)
  newKeys.sort()
  // A Version held from before the phone kept reasons has none, so the same one arriving again fills them in.
  const filled = held.every(({ reasons }) => reasons !== null)
  if (filled && heldKeys.join() === newKeys.join()) return
  for (const table of [
    schema.confirmedSeasonPlanVersions,
    schema.seasonPlanVersions,
  ]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

/** The Versions TrainWise last sent, their lowest format and the newest this build keeps, as the next Update's query names them. */
export const heldSeasonPlansOf = (
  db: PhoneDatabase
): Record<string, string> => {
  const held = db
    .select({
      id: schema.confirmedSeasonPlanVersions.id,
      approved: schema.confirmedSeasonPlanVersions.approved,
      format: schema.confirmedSeasonPlanVersions.format,
    })
    .from(schema.confirmedSeasonPlanVersions)
    // Not naming a Version without its reasons makes the next Update send it again.
    .where(isNotNull(schema.confirmedSeasonPlanVersions.reasons))
    .all()
  const seasonPlans = heldSeasonPlans(
    held.find(({ approved }) => approved)?.id ?? null,
    held.find(({ approved }) => !approved)?.id ?? null
  )
  if (held.length === 0) return { seasonPlans }
  // One held without a format reads as 0, older than any the API sends, so it comes again.
  const lowest = Math.min(...held.map(({ format }) => format ?? 0))
  return {
    seasonPlans,
    [SEASON_PLAN_FORMAT_PARAMETER]: `${lowest}`,
    [SEASON_PLAN_FORMAT_KNOWN_PARAMETER]: `${SEASON_PLAN_FORMAT}`,
  }
}

/**
 * Makes the Draft the current Season Plan on the phone, by TrainWise's own
 * rule: only the newest Draft, made from the plan that is current now.
 * Anything else TrainWise refuses, so the phone leaves it as it is. It keeps
 * every day begun as the current plan has them, and today too once the Athlete
 * trained, as TrainWise does, so nothing moves when the Update brings the
 * Version it approved.
 */
export const applyApprove: Apply<'approveSeasonPlan'> = (tx, { id }) => {
  const rows = tx.select().from(schema.seasonPlanVersions).all()
  const draft = rows.find((row) => row.id === id)
  if (draft === undefined || draft.approved) return
  const current = rows.find((row) => row.approved)
  if (draft.basedOnId !== (current?.id ?? null)) return
  if (rows.some((row) => row.draftedAt > draft.draftedAt)) return
  // A Proposal accepted before it makes a new Version first, so TrainWise refuses this Draft as made from an older plan.
  if (readAcceptedProposal(tx) !== undefined) return
  // Dated when applied, as TrainWise reads today when the approval arrives.
  const approved = approving(
    draft,
    current,
    dayOf(new Date()),
    tx
      .select({
        startedAt: schema.activities.startedAt,
        workoutId: schema.activities.workoutId,
        match: schema.activities.match,
      })
      .from(schema.activities)
      .all()
  )
  if (current !== undefined)
    tx.delete(schema.seasonPlanVersions)
      .where(eq(schema.seasonPlanVersions.id, current.id))
      .run()
  tx.update(schema.seasonPlanVersions)
    .set({ ...approved, approved: true })
    .where(eq(schema.seasonPlanVersions.id, id))
    .run()
}

export interface SeasonPlansOnPhone {
  /** The current Season Plan, or undefined before the Athlete approved one. */
  readonly current: PlanRow | undefined
  /** The Draft waiting for approval, or undefined when there is none. */
  readonly draft: PlanRow | undefined
  /** The Workouts of the current Season Plan, by ID, whose exercises the Athlete changed. */
  readonly own: ReadonlySet<string>
}

export const readSeasonPlans = (db: PhoneDatabase): SeasonPlansOnPhone => {
  const rows = db.select().from(schema.seasonPlanVersions).all()
  const changes = db.select().from(schema.exerciseChanges).all()
  const current = rows.find((row) => row.approved)
  const draft = rows.find((row) => !row.approved)
  return {
    current: current && withExerciseChanges(current, changes),
    // Accepting keeps a change of theirs where the Draft plans the same exercises, so it shows it too.
    draft: draft && withExerciseChanges(draft, changes),
    own: current === undefined ? new Set() : ownChangesIn(current, changes),
  }
}

const approvals = (
  db: PhoneDatabase,
  status: 'waiting' | 'accepted',
  name: 'approveSeasonPlan' | 'approveProposal' = 'approveSeasonPlan'
) =>
  db
    .select({ payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(and(eq(schema.outbox.name, name), eq(schema.outbox.status, status)))
    .all()
    .map(({ payload }) => (payload as { readonly id: string }).id)

export const DRAFT_MOVED_ON =
  'You accepted a change to your plan since this draft was made, so it can no longer be accepted.'
// Only TrainWise can tell: it refuses this Draft once it makes the change, and accepts it if it refuses the change.
export const DRAFT_WAITS =
  'You accepted a change to your plan that has not reached TrainWise yet, so this draft waits until it has.'

export const ACCEPTED_PROPOSAL_TABLES = [schema.outbox, schema.proposals]

/**
 * Whether a Proposal accepted on this phone has yet to come back as the
 * plan: `unsent` until TrainWise takes its approval, then `sent` until the
 * Update brings the Version it made. TrainWise refuses a Draft or another
 * Proposal made before that Version.
 */
export const readAcceptedProposal = (
  db: PhoneDatabase
): 'unsent' | 'sent' | undefined => {
  // Only an approval the outbox holds marks one approved, since an Update sends only Proposals still waiting.
  const accepted = db
    .select({ id: schema.proposals.id })
    .from(schema.proposals)
    .where(eq(schema.proposals.answer, 'approved'))
    .all()
    .map(({ id }) => id)
  if (accepted.length === 0) return undefined
  return approvals(db, 'accepted', 'approveProposal').some((id) =>
    accepted.includes(id)
  )
    ? 'sent'
    : 'unsent'
}

/** Why the Draft cannot be accepted on this phone, or undefined when it can. */
export const draftCannotAccept = (db: PhoneDatabase): string | undefined => {
  const accepted = readAcceptedProposal(db)
  if (accepted === undefined) return undefined
  return accepted === 'sent' ? DRAFT_MOVED_ON : DRAFT_WAITS
}

export const WAITING_DRAFT_TABLES = [
  schema.seasonPlanVersions,
  ...ACCEPTED_PROPOSAL_TABLES,
]

/**
 * The Draft waiting for the Athlete's answer beside the plan in force, which
 * Waiting for you lists, or undefined when there is none or it can no longer
 * be accepted. A first plan waits on Home and the Plan tab instead, where it
 * is read through.
 */
export const readWaitingDraft = (db: PhoneDatabase): PlanRow | undefined => {
  const { current, draft } = readSeasonPlans(db)
  if (current === undefined || draft === undefined) return undefined
  if (draft.basedOnId !== current.id) return undefined
  return draftCannotAccept(db) === undefined ? draft : undefined
}

/**
 * The Versions whose approval TrainWise has accepted, while the Update that
 * brings when it was approved has yet to arrive.
 */
export const readSentApprovals = (db: PhoneDatabase): readonly string[] =>
  approvals(db, 'accepted')

/** The current Season Plan as TrainWise holds it, while an approval made on the phone has not reached it yet. */
export const readHeldPlan = (db: PhoneDatabase): PlanRow | undefined =>
  approvals(db, 'waiting').length === 0
    ? undefined
    : db
        .select()
        .from(schema.confirmedSeasonPlanVersions)
        .where(eq(schema.confirmedSeasonPlanVersions.approved, true))
        .get()

export const DRAFTING_TABLES = [schema.outbox, schema.seasonPlanVersions]

/**
 * Whether the Athlete asked for a Draft that has not reached the phone yet,
 * since the phone cannot run the Training Engine and waits for an Update.
 */
export const isDrafting = (db: PhoneDatabase): boolean => {
  const asked = db
    .select({ payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'draftSeasonPlan'),
        inArray(schema.outbox.status, ['waiting', 'accepted'])
      )
    )
    .all()
    .map(({ payload }) => (payload as { readonly id: string }).id)
  if (asked.length === 0) return false
  const arrived = db
    .select({ id: schema.seasonPlanVersions.id })
    .from(schema.seasonPlanVersions)
    .where(inArray(schema.seasonPlanVersions.id, asked))
    .all()
  return arrived.length < asked.length
}
