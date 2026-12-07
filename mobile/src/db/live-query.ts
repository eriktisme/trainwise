import { getTableName, type Table } from 'drizzle-orm'
import { addDatabaseChangeListener } from 'expo-sqlite'
import { useMemo, useSyncExternalStore } from 'react'

import { useDatabase } from './context'
import type { Database } from './database'

/*
 * Reads synchronously, unlike drizzle's own useLiveQuery, so the first frame
 * already shows what the phone holds rather than an empty list.
 */
const liveRead = <T>(
  db: Database,
  read: (db: Database) => T,
  tables: readonly Table[]
) => {
  const names = new Set(tables.map(getTableName))
  let snapshot: { value: T } | undefined
  return {
    subscribe: (onChange: () => void) => {
      let frame: number | undefined
      // SQLite tells of each row on its own, so a page of a hundred Activities reads once a frame, not a hundred times.
      const subscription = addDatabaseChangeListener(
        ({ databaseFilePath, tableName }) => {
          if (
            databaseFilePath !== db.$client.databasePath ||
            !names.has(tableName)
          )
            return
          snapshot = undefined
          frame ??= requestAnimationFrame(() => {
            frame = undefined
            onChange()
          })
        }
      )
      return () => {
        subscription.remove()
        if (frame !== undefined) cancelAnimationFrame(frame)
      }
    },
    getSnapshot: (): T => {
      snapshot ??= { value: read(db) }
      return snapshot.value
    },
  }
}

/**
 * What `read` answers from the phone's database, read again whenever one of
 * `tables` changes. Declare `read` and `tables` outside the component, so
 * they stay the same from render to render.
 */
export const useLiveQuery = <T>(
  read: (db: Database) => T,
  tables: readonly Table[]
): T => {
  const db = useDatabase()
  const store = useMemo(() => liveRead(db, read, tables), [db, read, tables])
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}
