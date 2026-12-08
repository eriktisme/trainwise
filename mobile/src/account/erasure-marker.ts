import Storage from 'expo-sqlite/kv-store'

import { forgetPhoneDatabase } from '@/db/database'

import type { ErasureMarker } from './erasure'

// Outside every person's own file, so it outlives the file it names.
const KEY = 'erasing user'

export const erasureMarker: ErasureMarker & {
  readonly mark: (userId: string) => void
} = {
  erasing: () => Storage.getItemSync(KEY),
  mark: (userId) => Storage.setItemSync(KEY, userId),
  forget: forgetPhoneDatabase,
  clear: () => {
    Storage.removeItemSync(KEY)
  },
}
