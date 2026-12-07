import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { importProgress } from '@/db/schema'
import { readImportProgress } from '@/update/update'
import { ErrorState } from '@/ui/states'

import { describeImport } from './import-progress'

const readNotice = (db: Database) => describeImport(readImportProgress(db))

const TABLES = [importProgress]

/**
 * An Import of the Athlete's history that stopped short. One that is still
 * running shows as Home's arriving state instead, in `src/home`.
 */
export function ImportNotice() {
  const notice = useLiveQuery(readNotice, TABLES)

  if (notice === undefined || notice.kind === 'running') return null
  return (
    <View testID="import-progress" className="pt-3">
      <ErrorState title={notice.title} message={notice.message} />
    </View>
  )
}
