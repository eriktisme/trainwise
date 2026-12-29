import { AthleteExport } from '@repo/contracts'
import * as Sharing from 'expo-sharing'

import { type ApiResult, callApi } from '@/api/client'

import { fileToShare, removeSharedFiles, shareJson } from './share-file'
import { fileNameOn } from './wording'

/** Why no copy was shared: no signal, or TrainWise did not answer. */
export type NotShared = 'offline' | 'failed'

const notSharedOf = (result: Extract<ApiResult<never>, { ok: false }>) =>
  result.reason === 'offline' ? 'offline' : 'failed'

/*
 * Asks TrainWise for the Athlete's whole Export, writes it to a temporary
 * file and opens the phone's own share sheet with it, so they choose where it
 * goes: Files, Mail or AirDrop.
 */
export const shareExport = async (
  today: Date
): Promise<NotShared | undefined> => {
  if (!(await Sharing.isAvailableAsync())) return 'failed'
  const exported = await callApi('/v1/export', AthleteExport)
  if (!exported.ok) return notSharedOf(exported)
  const file = fileToShare(fileNameOn('trainwise-export', today))
  try {
    await file.write(`${JSON.stringify(exported.data, null, 2)}\n`)
    await shareJson(file, 'Share your TrainWise export')
  } finally {
    removeSharedFiles()
  }
  return undefined
}
