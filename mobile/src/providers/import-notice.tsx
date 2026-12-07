import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { importProgress } from '@/db/schema'
import { readImportProgress } from '@/update/update'
import { Card } from '@/ui/card'
import { ErrorState, LoadingState } from '@/ui/states'

import { describeImport } from './import-progress'

const readNotice = (db: Database) => describeImport(readImportProgress(db))

const TABLES = [importProgress]

/** How far the Import of the Athlete's history has got, while it runs; nothing once it is done. */
export function ImportNotice() {
  const notice = useLiveQuery(readNotice, TABLES)

  if (notice === undefined) return null
  return (
    <View testID="import-progress" className="pt-3">
      {notice.kind === 'running' ? (
        <Card>
          <LoadingState label={notice.label} />
        </Card>
      ) : (
        <ErrorState title={notice.title} message={notice.message} />
      )}
    </View>
  )
}
