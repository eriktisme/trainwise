import { AthleteExport } from '@repo/contracts'
import * as Sharing from 'expo-sharing'

import { type ApiResult, callApi } from '@/api/client'
import { gotNoAnswer } from '@/api/status'
import type { NotCopied } from '@/data-copy/data-copy'

import { fileToShare, shareJson } from './share-file'
import { fileNameOn } from './wording'

const notSharedOf = (
  result: Extract<ApiResult<never>, { ok: false }>
): NotCopied =>
  gotNoAnswer(result.reason)
    ? result.reason
    : result.reason === 'rate limited'
      ? 'too many'
      : 'failed'

/*
 * Asks TrainWise for the Athlete's whole Export, writes it to a temporary
 * file and opens the phone's own share sheet with it, so they choose where it
 * goes: Files, Mail or AirDrop.
 */
export const shareExport = async (
  today: Date,
  wanted: () => boolean
): Promise<NotCopied | undefined> => {
  if (!(await Sharing.isAvailableAsync())) return 'failed'
  const exported = await callApi('/v1/export', AthleteExport)
  if (!exported.ok) return notSharedOf(exported)
  const { file, remove } = fileToShare(fileNameOn('trainwise-export', today))
  try {
    await file.write(`${JSON.stringify(exported.data, null, 2)}\n`)
    if (wanted()) await shareJson(file, 'Share your TrainWise export')
  } finally {
    remove()
  }
  return undefined
}
