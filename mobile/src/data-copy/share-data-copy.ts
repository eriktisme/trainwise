import { type FileHandle, FileMode } from 'expo-file-system'

import { downloadApi } from '@/api/client'
import { fileToShare, shareJson } from '@/export/share-file'
import { fileNameOn } from '@/export/wording'

import { type NotCopied, shareDataCopy } from './data-copy'

/** Downloads everything TrainWise keeps about the Athlete, and opens the share sheet with it if it is still `wanted`. */
export const downloadEverything = async (
  today: Date,
  wanted: () => boolean
): Promise<NotCopied | undefined> => {
  const { file, remove } = fileToShare(
    fileNameOn('trainwise-everything', today)
  )
  let handle: FileHandle
  try {
    handle = file.open(FileMode.WriteOnly)
  } catch {
    remove()
    return 'failed'
  }
  const close = () => {
    if (handle.offset !== null) handle.close()
  }
  return shareDataCopy({
    receive: (onBytes) => downloadApi('/v1/me/data', onBytes),
    write: (bytes) => handle.writeBytesSync(bytes),
    share: async () => {
      close()
      if (wanted())
        await shareJson(file, 'Share everything TrainWise keeps about you')
    },
    remove: () => {
      close()
      remove()
    },
  })
}
