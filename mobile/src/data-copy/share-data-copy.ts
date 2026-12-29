import { type File, type FileHandle, FileMode } from 'expo-file-system'

import { downloadApi } from '@/api/client'
import { fileToShare, removeSharedFiles, shareJson } from '@/export/share-file'
import { fileNameOn } from '@/export/wording'

import { type NotCopied, shareDataCopy } from './data-copy'

/** Downloads everything TrainWise keeps about the Athlete, and opens the share sheet with it. */
export const downloadEverything = async (
  today: Date
): Promise<NotCopied | undefined> => {
  let file: File
  let handle: FileHandle
  try {
    file = fileToShare(fileNameOn('trainwise-everything', today))
    handle = file.open(FileMode.WriteOnly)
  } catch {
    // Such as a phone with no space left.
    return 'failed'
  }
  const close = () => {
    if (handle.offset !== null) handle.close()
  }
  return shareDataCopy({
    receive: (onBytes) => downloadApi('/v1/me/data', onBytes),
    write: (bytes) => handle.writeBytesSync(bytes),
    share: () => {
      close()
      return shareJson(file, 'Share everything TrainWise keeps about you')
    },
    remove: () => {
      close()
      removeSharedFiles()
    },
  })
}
