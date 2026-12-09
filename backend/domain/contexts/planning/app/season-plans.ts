import { ENGINE_VERSION, type PlanInput, planSeason } from '@/domain/engine'

import {
  ACCEPTED,
  firstDayOf,
  redraftFirstDay,
  refused,
  type SeasonPlanAnswer,
  whyNotApprovable,
  withinReach,
  wouldRepeat,
} from '../domain/season-plan'
import type { SeasonPlanPorts } from './ports'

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

/** What the engine plans from now, starting on a day. */
export const inputAt = async (
  { inputFor, now }: SeasonPlanPorts,
  startsOn: string
): Promise<PlanInput | null> => {
  const input = await inputFor(startsOn)
  return input === null ? null : withinReach(input, now())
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

/** Why a change made no new Draft. */
export type RedraftSkipped =
  | 'no season plan yet'
  | 'drafted since the change'
  | 'unchanged'

/**
 * Drafts again after something the engine plans from changed. It leaves an
 * Athlete without any Version to ask for their first, and a Version drafted
 * after the change already holds it, such as the one the phone asks for
 * right after setting Availability, so a job never pushes it aside.
 */
export const redraftSeasonPlan = async (
  ports: SeasonPlanPorts,
  { id, changedAt }: { readonly id: string; readonly changedAt: Date }
): Promise<SeasonPlanAnswer | RedraftSkipped> => {
  const { seasonPlans, now } = ports
  await seasonPlans.lock()
  // The ID comes from the message that asked for it, so a repeat finds it.
  if ((await seasonPlans.find(id)) !== null) return ACCEPTED
  const newest = await seasonPlans.newest()
  if (newest === null) return 'no season plan yet'
  if (newest !== null && newest.draftedAt >= changedAt)
    return 'drafted since the change'
  const input = await inputAt(ports, redraftFirstDay(newest, now()))
  if (input === null) return refused('no availability')
  if (newest !== null && wouldRepeat(newest, ENGINE_VERSION, input))
    return 'unchanged'
  return store(ports, id, input)
}

/** Makes a Draft the current Season Plan; the Version it replaces stays as it was. */
export const approveSeasonPlan = async (
  { seasonPlans }: SeasonPlanPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  await seasonPlans.lock()
  const draft = await seasonPlans.find(id)
  if (draft === null) return refused('season plan not found')
  const current = await seasonPlans.current()
  // Approving the current one again, as a repeated Command does, changes nothing.
  if (current?.id === id) return ACCEPTED
  const newest = await seasonPlans.newest()
  const refusal = whyNotApprovable(draft, current?.id ?? null, newest?.id ?? id)
  if (refusal !== null) return refused(refusal)
  await seasonPlans.approve(id)
  return ACCEPTED
}
