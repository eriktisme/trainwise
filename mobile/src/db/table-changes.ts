/** A row SQLite reports changed, as expo-sqlite's change listener hands it over. */
export interface TableChange {
  readonly databaseFilePath: string
  readonly tableName: string
}

/** The part of an open database `watchTables` needs. */
export interface WatchedDatabase {
  readonly getAllSync: <T>(source: string) => T[]
}

/**
 * Calls `changed` whenever SQLite reports a row of one of `tables` in `db`
 * changed, until the returned stop runs. `listen` is expo-sqlite's
 * `addDatabaseChangeListener`.
 */
export const watchTables = (
  db: WatchedDatabase,
  tables: ReadonlySet<string>,
  listen: (listener: (change: TableChange) => void) => {
    readonly remove: () => void
  },
  changed: () => void
): (() => void) => {
  // Not databasePath: SQLite follows symlinks, and on an iPhone /var leads to /private/var, so only its own name matches.
  const file = db
    .getAllSync<{ name: string; file: string }>('PRAGMA database_list')
    .find(({ name }) => name === 'main')?.file
  const subscription = listen(({ databaseFilePath, tableName }) => {
    if (databaseFilePath === file && tables.has(tableName)) changed()
  })
  return () => subscription.remove()
}
