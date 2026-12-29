import { AthleteExport } from '@repo/contracts'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

import { type ApiResult, callApi } from '@/api/client'
import { gotNoAnswer, type NoAnswer } from '@/api/status'

import { exportFileName } from './wording'

/** Why no copy was shared; `failed` is a fault of TrainWise's own. */
export type NotShared = NoAnswer | 'failed'

const notSharedOf = (
  result: Extract<ApiResult<never>, { ok: false }>
): NotShared => (gotNoAnswer(result.reason) ? result.reason : 'failed')

/*
 * Asks TrainWise for the Athlete's whole Export, writes it to a file in the
 * app's cache, which iOS may clear, and opens the phone's own share sheet
 * with it, so they choose where it goes: Files, Mail or AirDrop.
 */
export const shareExport = async (
  today: Date
): Promise<NotShared | undefined> => {
  if (!(await Sharing.isAvailableAsync())) return 'failed'
  const exported = await callApi('/v1/export', AthleteExport)
  if (!exported.ok) return notSharedOf(exported)
  const file = new File(Paths.cache, exportFileName(today))
  file.create({ overwrite: true })
  await file.write(`${JSON.stringify(exported.data, null, 2)}\n`)
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Share your TrainWise export',
  })
  return undefined
}
