import { randomUUID } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

const everyShare = () => new Directory(Paths.cache, 'to-share')

/** Removes every file made to be shared, such as one the app was closed on, which holds the Athlete's own data. */
export const removeSharedFiles = (): void => {
  if (everyShare().exists) everyShare().delete()
}

/** An empty file to share, in a folder of its own, so one share never touches another's file of the same name. */
export const fileToShare = (
  name: string
): { readonly file: File; readonly remove: () => void } => {
  const folder = new Directory(everyShare(), randomUUID())
  folder.create({ intermediates: true })
  const file = new File(folder, name)
  file.create()
  return {
    file,
    remove: () => {
      if (folder.exists) folder.delete()
    },
  }
}

/** Opens the phone's share sheet with a JSON file; settles once the Athlete is done with it. */
export const shareJson = (file: File, dialogTitle: string): Promise<void> =>
  Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle,
  })
