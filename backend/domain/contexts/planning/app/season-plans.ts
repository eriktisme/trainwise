import {
  brokenByWaiting,
  loadingWeeksUpTo,
  type PlanInput,
  planSeason,
  type SeasonPlan,
} from '@/domain/engine'

import { weekOf } from '../domain/forecast'
import {
  ACCEPTED,
  firstDayOf,
  draftAfterApprovalIdOf,
  inputsMoved,
  keepingDaysPlanned,
  keptIdOf,
  redraftFirstDay,
  refused,
  type SeasonPlanAnswer,
  type SeasonPlanVersion,
  todayAsDrafted,
  whyNotApprovable,
  withinReach,
} from '../domain/season-plan'
import type { ApprovalPorts, SeasonPlanPorts } from './ports'

const store = async (
  { seasonPlans }: SeasonPlanPorts,
  id: string,
  input: PlanInput
): Promise<SeasonPlanAnswer> => {
  const plan = planSeason(input)
  const current = await seasonPlans.current()
  await seasonPlans.add({
    id,
    basedOnId: current?.id ?? null,
    engineVersion: plan.engineVersion,
    input,
    plan,
  })
  return ACCEPTED
}

/**
 * How many loading Weeks in a row the Athlete trained right before the Week
 * of a day, as a Version holds them. A Version approving a Draft after the
 * Draft's first Week holds the Draft's Weeks before the one it was approved
 * in, but the Athlete trained those by the Version before it.
 */
const loadingWeeksLived = async (
  seasonPlans: SeasonPlanPorts['seasonPlans'],
  version: Omit<SeasonPlanVersion, 'draftedAt'>,
  day: string
): Promise<number> => {
  const { input, plan, keptUntil, basedOnId } = version
  // Set only when approving kept a day the Draft planned otherwise, or a first plan waited, with no plan before it to train by; days kept as the Draft planned were trained as it planned them.
  const approvedIn = keptUntil === undefined ? null : weekOf(keptUntil)
  if (approvedIn === null || approvedIn <= weekOf(plan.startsOn))
    return loadingWeeksUpTo(input, plan, day)
  const before = basedOnId === null ? null : await seasonPlans.find(basedOnId)
  const lived =
    before === null
      ? 0
      : await loadingWeeksLived(
          seasonPlans,
          before,
          day < approvedIn ? day : approvedIn
        )
  if (weekOf(day) <= approvedIn) return lived
  const from = {
    ...plan,
    startsOn: approvedIn,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.filter((week) => week.startsOn >= approvedIn),
    })),
  }
  return loadingWeeksUpTo({ ...input, loadingWeeksBefore: lived }, from, day)
}

/** What the engine plans from now, starting on a day, carrying on the recovery Week rhythm the Athlete trained, by the current Version or the one about to be. */
export const inputAt = async (
  { inputFor, now, seasonPlans }: SeasonPlanPorts,
  startsOn: string,
  approving?: Omit<SeasonPlanVersion, 'draftedAt'>
): Promise<PlanInput | null> => {
  const input = await inputFor(startsOn)
  if (input === null) return null
  const current = approving ?? (await seasonPlans.current())
  const loadingWeeksBefore =
    current === null
      ? 0
      : await loadingWeeksLived(seasonPlans, current, startsOn)
  // Left out at none, so an input that carries no rhythm is stored as before engine 1.28.0.
  return withinReach(
    loadingWeeksBefore === 0 ? input : { ...input, loadingWeeksBefore },
    now()
  )
}

/** Drafts the Season Plan the Athlete asked for, from the phone's today, whatever the last Draft was. */
export const draftSeasonPlan = async (
  ports: SeasonPlanPorts,
  { id, startsOn }: { readonly id: string; readonly startsOn: string }
): Promise<SeasonPlanAnswer> => {
  await ports.seasonPlans.lock()
  // A Draft's ID is made on the phone, so a repeated Command finds it.
  if ((await ports.seasonPlans.find(id)) !== null) return ACCEPTED
  const input = await inputAt(ports, firstDayOf(startsOn, ports.now()))
  if (input === null) return refused('no availability')
  return store(ports, id, input)
}

/**
 * Leaves the Season Plan as it is and stops offering the Draft; what it was
 * made from stays saved. Declining a stale Draft is accepted too, so the
 * Athlete can always clear what the phone shows, and so is declining again.
 */
export const declineSeasonPlan = async (
  { seasonPlans }: SeasonPlanPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  await seasonPlans.lock()
  const draft = await seasonPlans.find(id)
  if (draft === null) return refused('season plan not found')
  const current = await seasonPlans.current()
  if (current === null) return refused('no season plan to keep')
  if (current.id === id || current.id === keptIdOf(id))
    return refused('season plan approved')
  await seasonPlans.decline(id)
  return ACCEPTED
}

/**
 * Whether a declined Draft still stands and the inputs hold nothing it did
 * not: the changes the Athlete declined and no more, so a synced Activity or
 * an accepted Proposal never offers them again, or the plan they kept, as
 * when they undid the declined change. Only a change of their own drafts.
 */
export const nothingNewSinceDecline = async (
  ports: SeasonPlanPorts
): Promise<boolean> => {
  const { seasonPlans } = ports
  const declined = await seasonPlans.standingDecline()
  if (declined === null) return false
  // Each read on the Version's own first day, so the days passing alone never count.
  const sinceDeclined = await inputAt(ports, declined.input.startsOn)
  if (sinceDeclined === null || !inputsMoved(declined, sinceDeclined))
    return true
  const current = await seasonPlans.current()
  if (current === null) return false
  const sinceKept = await inputAt(ports, current.input.startsOn)
  return sinceKept !== null && !inputsMoved(current, sinceKept)
}

/** Why a change made no new Draft. */
export type RedraftSkipped = 'no season plan yet' | 'unchanged'

/**
 * Drafts again after something the engine plans from changed. It leaves an
 * Athlete without any Version to ask for their first, and drafts nothing
 * when the newest Version was drafted from the inputs as they are now, such
 * as the one the phone asks for right after setting Availability, so a job
 * never pushes it aside. An Activity synced since counts only once that
 * Version is approved, so no Draft waits. It compares the inputs, never
 * when each was written, so a change committed while an approval was
 * storing a Version from the inputs before it is still drafted.
 */
export const redraftSeasonPlan = async (
  ports: SeasonPlanPorts,
  { id }: { readonly id: string }
): Promise<SeasonPlanAnswer | RedraftSkipped> => {
  const { seasonPlans, now } = ports
  await seasonPlans.lock()
  // The ID comes from the message that asked for it, so a repeat finds it.
  if ((await seasonPlans.find(id)) !== null) return ACCEPTED
  const newest = await seasonPlans.newest()
  if (newest === null) return 'no season plan yet'
  const since = await inputAt(ports, newest.input.startsOn)
  if (since === null) return refused('no availability')
  const approved = (await seasonPlans.current())?.id === newest.id
  if (!inputsMoved(newest, since, { history: approved })) return 'unchanged'
  if (await nothingNewSinceDecline(ports)) return 'unchanged'
  const firstDay = redraftFirstDay(newest, now(), await ports.today())
  const input =
    firstDay === newest.input.startsOn ? since : await inputAt(ports, firstDay)
  if (input === null) return refused('no availability')
  return store(ports, id, input)
}

/**
 * Whether Activities stored or removed from `from`, their first day where
 * the Athlete was, may change the history the newest Version was drafted
 * from, while it is approved and so no Draft waits, which a redraft would
 * push aside. History holds only days before a Version's first day.
 */
export const historyMayHaveMoved = async (
  { seasonPlans }: SeasonPlanPorts,
  from: string
): Promise<boolean> => {
  // So an approval in flight either sees these Activities or is seen as approved.
  await seasonPlans.lock()
  const newest = await seasonPlans.newest()
  if (newest === null) return false
  if ((await seasonPlans.current())?.id !== newest.id) return false
  return from < newest.input.startsOn
}

/**
 * Makes a Draft the current Season Plan; the Version it replaces stays as it
 * was. A day already planned, up to the Athlete's today, keeps its Workouts,
 * since one may be done or matched, except that today, while nothing on it
 * is done, takes as much of the Draft's today as `todayAsDrafted` allows, so
 * time off from today reaches it: when the Draft plans one differently, the
 * Version approved is the Draft with those days kept, under its own ID, and
 * so is a later day holding a Workout an Activity carried out. The Version
 * approved holds the Draft's input, so when the inputs moved on since the
 * Draft it drafts on top of it. For a change such as pain reported meanwhile
 * that only spares the Athlete the delay of the change's own redraft; for an
 * Activity synced while the Draft waited it is the only redraft, since
 * none was announced then, so the Draft was not pushed aside.
 *
 * A Draft that waited, and would break a rule from today that one made today
 * keeps, is refused, and that one is offered instead, since the Athlete
 * approves only what they saw.
 */
export const approveSeasonPlan = async (
  ports: ApprovalPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  const { seasonPlans, today, todayDone, daysPlanned, daysDoneAfter, now } =
    ports
  await seasonPlans.lock()
  const draft = await seasonPlans.find(id)
  if (draft === null) return refused('season plan not found')
  const current = await seasonPlans.current()
  // Approving the current one again, as a repeated Command does, changes nothing.
  if (current?.id === id || current?.id === keptIdOf(id)) return ACCEPTED
  const newest = await seasonPlans.newest()
  if ((await seasonPlans.declinedAt(id)) !== null)
    return refused('season plan declined')
  const refusal = whyNotApprovable(draft, current?.id ?? null, newest?.id ?? id)
  if (refusal !== null) return refused(refusal)
  const until = await today()
  const begun = await todayDone()
  const keeping = async (drafted: SeasonPlan) =>
    keepingDaysPlanned(drafted, [
      ...(await daysPlanned(drafted.startsOn, until)).map((day) =>
        day.date === until && !begun ? todayAsDrafted(day, drafted) : day
      ),
      ...(await daysDoneAfter(until)),
    ])
  const plan = await keeping(draft.plan)
  // Waited only once its first day is over everywhere, since `until` is the furthest east's while their time zone is not known.
  const waited = redraftFirstDay(draft, now(), until) !== draft.input.startsOn
  const firstWaited = waited && current === null
  const approving =
    plan === draft.plan && !firstWaited
      ? draft
      : {
          id: keptIdOf(id),
          basedOnId: draft.basedOnId,
          engineVersion: draft.engineVersion,
          input: draft.input,
          plan,
          keptUntil: until,
        }
  const from = waited ? await inputAt(ports, until, approving) : null
  if (from !== null) {
    const fresh = await keeping(planSeason(from))
    if (brokenByWaiting(from, draft.plan, plan, fresh).length > 0) {
      await store(ports, draftAfterApprovalIdOf(id), from)
      return { ...refused('draft waited too long'), keepsWrites: true }
    }
  }
  if (approving !== draft) await seasonPlans.add(approving)
  await seasonPlans.approve(approving.id)
  // Read on the Draft's own first day, so only a change to the inputs counts, never the days passing.
  const again = await inputAt(ports, draft.input.startsOn)
  if (again === null || !inputsMoved(draft, again, { history: true }))
    return ACCEPTED
  const fresh = await inputAt(ports, redraftFirstDay(draft, now(), until))
  if (fresh !== null) await store(ports, draftAfterApprovalIdOf(id), fresh)
  return ACCEPTED
}
