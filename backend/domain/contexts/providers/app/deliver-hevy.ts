import type { LiftedSession } from '@repo/strength'

import type { SeasonPlan } from '@/domain/engine'

import type { Delivery, DeliveryFailure } from '../domain/delivery'
import {
  HEVY_FOLDER,
  type HevyRoutine,
  type HevySlot,
  type SlotChange,
  slotChanges,
  wantedRoutines,
} from '../domain/hevy'
import {
  type AskHevyPorts,
  type HevyApi,
  type HevyAsked,
  type HevyFailure,
  type HevyKey,
  hevyKey,
} from './ask-hevy'
import { type Claim, type Lease, windowFor } from './deliver-workouts'

/** The approved Season Plan, by its Version, and what TrainWise keeps of the Athlete's Hevy routines. */
export interface HevyState {
  readonly approved: {
    readonly versionId: string
    readonly plan: SeasonPlan
  } | null
  readonly deliveries: readonly Delivery[]
  readonly slots: readonly HevySlot[]
  readonly timeZone: string | null
  /** The strength Activities recent enough to say what the Athlete lifted last time. */
  readonly lifted: readonly LiftedSession[]
}

export interface DeliverHevyPorts extends AskHevyPorts {
  readonly hevy: HevyApi
  readonly newLeaseId: () => string
  readonly claim: (leaseId: string) => Promise<Claim>
  /** Reads, as the Athlete, in a transaction of its own. */
  readonly read: () => Promise<HevyState>
  readonly doneOn: (day: string) => Promise<boolean>
  /** Saves each Delivery's status while the lease holds; false once it does not. */
  readonly mark: (
    lease: Lease,
    deliveries: readonly Delivery[]
  ) => Promise<boolean>
  /** Keeps a routine's ID the moment Hevy gave it, so a retry updates it rather than making another; its content only while the lease holds. */
  readonly keepSlot: (lease: Lease, slot: HevySlot) => Promise<void>
  /** Saves what Hevy holds while the lease holds, and asks again if a Version other than `versionId` is approved now. */
  readonly settle: (
    lease: Lease,
    versionId: string | null,
    change: {
      readonly sent: readonly Delivery[]
      readonly forgotten: readonly string[]
    }
  ) => Promise<boolean>
  readonly release: (lease: Lease) => Promise<void>
}

/** What sending to Hevy came to; `unavailable` and `busy` are worth trying again, and `superseded` asked again itself. */
export type DeliveringToHevy =
  | { readonly outcome: 'delivered' | 'in step' | 'busy' | 'superseded' }
  | HevyFailure

// A refused request is tried again each night, as one Hevy did not answer is.
const failureOf = (outcome: HevyFailure['outcome']): DeliveryFailure => {
  if (outcome === 'unavailable' || outcome === 'forbidden') return 'unreachable'
  if (outcome === 'routine limit') return 'routine limit'
  return 'not connected'
}

// Enough for an account with hundreds of routines; past it, a new routine is made rather than one found.
const MOST_PAGES = 50

type Opened = Extract<HevyKey, { outcome: 'opened' }>

/*
 * The TrainWise folder and the routines already in it, oldest first, as a
 * request whose answer was lost, or an earlier Connection, left them, so a
 * slot TrainWise lost track of takes one of those before a new one is made.
 */
const findFolder = async (
  ports: DeliverHevyPorts,
  key: Opened
): Promise<
  | { outcome: 'found'; folderId: number; routineIds: string[] }
  | Exclude<HevyAsked<unknown>, { outcome: 'answered' }>
> => {
  let folderId: number | undefined
  for (let page = 1; page <= MOST_PAGES && folderId === undefined; page += 1) {
    const listed = await key.ask((accessToken) =>
      ports.hevy.folders(accessToken, page)
    )
    if (listed.outcome !== 'answered') return listed
    folderId = listed.value.folders
      .filter(({ title }) => title === HEVY_FOLDER)
      .map(({ id }) => id)
      .toSorted((a, b) => a - b)[0]
    if (page >= listed.value.pageCount) break
  }
  if (folderId === undefined) {
    const made = await key.ask((accessToken) =>
      ports.hevy.createFolder(accessToken, HEVY_FOLDER)
    )
    if (made.outcome !== 'answered') return made
    return { outcome: 'found', folderId: made.value.id, routineIds: [] }
  }
  const inFolder: { id: string; createdAt: string }[] = []
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const listed = await key.ask((accessToken) =>
      ports.hevy.routines(accessToken, page)
    )
    if (listed.outcome !== 'answered') return listed
    inFolder.push(
      ...listed.value.routines.filter((each) => each.folderId === folderId)
    )
    if (page >= listed.value.pageCount) break
  }
  return {
    outcome: 'found',
    folderId,
    routineIds: inFolder
      .toSorted(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
      )
      .map(({ id }) => id),
  }
}

/**
 * Keeps the Athlete's next strength Workouts in the TrainWise folder of
 * their Hevy account, one per routine, updated in place, since Hevy's
 * routines have no date and its API cannot delete one. One run at a time.
 */
export const deliverHevyWorkouts = async (
  ports: DeliverHevyPorts
): Promise<DeliveringToHevy> => {
  const leaseId = ports.newLeaseId()
  const claim = await ports.claim(leaseId)
  if (claim.outcome !== 'claimed') return claim
  const lease: Lease = { id: leaseId, connectedAt: claim.connectedAt }
  try {
    const { approved, deliveries, slots, timeZone, lifted } = await ports.read()
    const window = await windowFor(ports, timeZone)
    const wanted =
      approved === null ? [] : wantedRoutines(approved.plan, window, lifted)
    const wantedKeys = new Set(wanted.map(({ key }) => key))
    // Its routine now carries another Workout, or rests.
    const forgotten = deliveries
      .filter(({ key }) => !wantedKeys.has(key))
      .map(({ key }) => key)
    const versionId = approved?.versionId ?? null
    const changes = slotChanges(wanted, slots, deliveries)
    if (changes.length === 0) {
      if (forgotten.length > 0)
        await ports.settle(lease, versionId, { sent: [], forgotten })
      return { outcome: 'in step' }
    }
    const kept = new Map(slots.map((slot) => [slot.slot, slot]))
    const delivery = (
      change: SlotChange,
      status: Delivery['status'],
      failure: DeliveryFailure | null
    ): Delivery[] =>
      change.wanted === undefined
        ? []
        : [
            {
              key: change.wanted.key,
              date: change.wanted.date,
              status,
              failure,
              eventId: kept.get(change.slot)?.routineId ?? null,
              content: status === 'sent' ? change.content : null,
            },
          ]
    if (
      !(await ports.mark(
        lease,
        changes.flatMap((change) => delivery(change, 'sending', null))
      ))
    )
      return { outcome: 'superseded' }
    const done = new Set<SlotChange>()
    // What already reached Hevy says so; only the rest failed.
    const failed = async (failure: HevyFailure): Promise<DeliveringToHevy> => {
      await ports.mark(
        lease,
        changes.flatMap((change) =>
          done.has(change)
            ? delivery(change, 'sent', null)
            : delivery(change, 'failed', failureOf(failure.outcome))
        )
      )
      return failure
    }
    const key = await hevyKey(ports)
    if (key.outcome !== 'opened') return await failed(key)

    const keep = async (slot: HevySlot) => {
      kept.set(slot.slot, slot)
      await ports.keepSlot(lease, slot)
    }
    let folder: { folderId: number; routineIds: string[] } | undefined
    // Routines Hevy no longer has, so none is taken again.
    const gone = new Set<string>()
    const create = async (
      change: SlotChange
    ): Promise<HevyAsked<unknown> | undefined> => {
      if (folder === undefined) {
        const found = await findFolder(ports, key)
        if (found.outcome !== 'found') return found
        folder = found
      }
      const adopted = folder.routineIds.find(
        (id) =>
          !gone.has(id) &&
          ![...kept.values()].some((slot) => slot.routineId === id)
      )
      if (adopted !== undefined) {
        // Its content is unknown, so it is sent next.
        await keep({
          slot: change.slot,
          routineId: adopted,
          folderId: folder.folderId,
          content: null,
        })
        return undefined
      }
      const { folderId } = folder
      const made = await key.ask((accessToken) =>
        ports.hevy.createRoutine(accessToken, folderId, change.routine)
      )
      if (made.outcome !== 'answered') return made
      await keep({
        slot: change.slot,
        routineId: made.value.id,
        folderId: folder.folderId,
        content: change.content,
      })
      return made
    }
    const send = async (
      change: SlotChange,
      routine: HevyRoutine
    ): Promise<HevyAsked<unknown>> => {
      let slot = kept.get(change.slot)
      if (slot === undefined) {
        const made = await create(change)
        if (made !== undefined) return made
        slot = kept.get(change.slot)
        if (slot === undefined) throw new Error('A Hevy slot was not kept.')
      }
      const updated = await key.ask((accessToken) =>
        ports.hevy.updateRoutine(
          accessToken,
          slot.routineId,
          slot.folderId,
          routine
        )
      )
      // The Athlete deleted it in Hevy, so it is made again.
      if (updated.outcome === 'missing') {
        gone.add(slot.routineId)
        kept.delete(change.slot)
        return create(change).then((made) => made ?? send(change, routine))
      }
      if (updated.outcome === 'answered')
        await keep({ ...slot, content: change.content })
      return updated
    }
    for (const change of changes) {
      const answer = await send(change, change.routine)
      if (answer.outcome !== 'answered')
        return await failed(
          answer.outcome === 'missing' ? { outcome: 'unavailable' } : answer
        )
      done.add(change)
    }
    const settled = await ports.settle(lease, versionId, {
      sent: changes.flatMap((change) => delivery(change, 'sent', null)),
      forgotten,
    })
    return { outcome: settled ? 'delivered' : 'superseded' }
  } finally {
    await ports.release(lease)
  }
}
