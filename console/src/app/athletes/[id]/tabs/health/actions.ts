'use server'

import { type HealthData, HealthWhy } from '@repo/contracts'

import { whyOf } from '../../../../../audit/why'
import { backend } from '../../../../../backend'
import { operator } from '../../../../../operator'

/** Opens an Athlete's health data for the reason and ticket in the form, then reads it; the database, not this, decides what may be read. */
export const openHealthData = async (
  athleteId: string,
  form: FormData
): Promise<HealthData | 'no reason' | 'not found' | 'closed'> => {
  const why = HealthWhy.safeParse(whyOf(form))
  if (!why.success) return 'no reason'
  const who = await operator()
  if (!(await backend().openHealthData(who, why.data, athleteId)))
    return 'not found'
  return (await backend().healthDataOf(who, athleteId)) ?? 'closed'
}

/** Reads it again while it is open; `closed` once it no longer is. */
export const readHealthData = async (
  athleteId: string
): Promise<HealthData | 'closed'> =>
  (await backend().healthDataOf(await operator(), athleteId)) ?? 'closed'

/** Ends every opening of it by this operator, in any tab, before its time. */
export const closeHealthData = async (athleteId: string): Promise<true> =>
  backend().closeHealthData(await operator(), athleteId)
