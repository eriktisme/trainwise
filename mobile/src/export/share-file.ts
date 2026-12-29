import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

// One folder of its own, so whatever a share left behind can be removed whole.
const folder = () => new Directory(Paths.cache, 'to-share')

/** Removes every file made to be shared, which holds the Athlete's own data. */
export const removeSharedFiles = (): void => {
  if (folder().exists) folder().delete()
}

/** An empty file to share, in place of any before it. */
export const fileToShare = (name: string): File => {
  removeSharedFiles()
  folder().create({ intermediates: true })
  const file = new File(folder(), name)
  file.create()
  return file
}

/** Opens the phone's share sheet with a JSON file; settles once the Athlete is done with it. */
export const shareJson = (file: File, dialogTitle: string): Promise<void> =>
  Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle,
  })
