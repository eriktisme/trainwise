import { ENGINE_VERSION, planSeason } from '@/domain/engine'

import {
  ACCEPTED,
  firstDayOf,
  refused,
  type SeasonPlanAnswer,
  whyNotApprovable,
  wouldRepeat,
} from '../domain/season-plan'
import type { SeasonPlanPorts } from './ports'

const draftWith = async (
  { seasonPlans, inputFor, now }: SeasonPlanPorts,
  { id, startsOn }: { readonly id: string; readonly startsOn: string },
  repeat: 'draft' | 'skip'
): Promise<SeasonPlanAnswer | 'unchanged'> => {
  await seasonPlans.lock()
  // A Draft's ID is made on the phone, or from the message that asked for it, so a repeat finds it.
  if ((await seasonPlans.find(id)) !== null) return ACCEPTED
  const input = await inputFor(startsOn)
  if (input === null) return refused('no availability')
  const newest = await seasonPlans.newest()
  if (
    repeat === 'skip' &&
    newest !== null &&
    wouldRepeat(newest, ENGINE_VERSION, input)
  )
    return 'unchanged'
  const plan = planSeason(input)
  const current = await seasonPlans.current()
  await seasonPlans.add({
    id,
    basedOnId: current?.id ?? null,
    engineVersion: plan.engineVersion,
    input,
    plan,
    draftedAt: now(),
  })
  return ACCEPTED
}

/** Drafts the Season Plan the Athlete asked for, from the phone's today, whatever the last Draft was. */
export const draftSeasonPlan = async (
  ports: SeasonPlanPorts,
  draft: { readonly id: string; readonly startsOn: string }
): Promise<SeasonPlanAnswer> => {
  const drafted = await draftWith(
    ports,
    { id: draft.id, startsOn: firstDayOf(draft.startsOn, ports.now()) },
    'draft'
  )
  return drafted === 'unchanged' ? ACCEPTED : drafted
}

/** Drafts again after something the engine plans from changed, unless the newest Version already says the same. */
export const redraftSeasonPlan = (
  ports: SeasonPlanPorts,
  draft: { readonly id: string; readonly startsOn: string }
): Promise<SeasonPlanAnswer | 'unchanged'> => draftWith(ports, draft, 'skip')

/** Makes a Draft the current Season Plan; the Version it replaces stays as it was. */
export const approveSeasonPlan = async (
  { seasonPlans, now }: SeasonPlanPorts,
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
  await seasonPlans.approve(id, now())
  return ACCEPTED
}
