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

type LiveRead = ReturnType<typeof liveRead>

// One store for each database and `read`, so screens reading the same query share one answer and one array.
const stores = new WeakMap<Database, WeakMap<object, LiveRead>>()

const storeOf = <T>(
  db: Database,
  read: (db: Database) => T,
  tables: readonly Table[]
) => {
  const byRead = stores.get(db) ?? new WeakMap<object, LiveRead>()
  stores.set(db, byRead)
  const store = byRead.get(read) ?? liveRead(db, read, tables)
  byRead.set(read, store)
  return store as ReturnType<typeof liveRead<T>>
}

/**
 * What `read` answers from the phone's database, read again whenever one of
 * `tables` changes. Declare `read` and `tables` outside the component, so
 * they stay the same from render to render, and give one `read` the same
 * `tables` wherever it is used.
 */
export const useLiveQuery = <T>(
  read: (db: Database) => T,
  tables: readonly Table[]
): T => {
  const db = useDatabase()
  const store = useMemo(() => storeOf(db, read, tables), [db, read, tables])
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}
