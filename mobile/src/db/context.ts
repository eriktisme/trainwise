import { createContext, use } from 'react'

import type { Database } from './database'

export const DatabaseContext = createContext<Database | undefined>(undefined)

/** The signed-in person's database, for any screen under `(app)`. */
export const useDatabase = (): Database => {
  const db = use(DatabaseContext)
  if (db === undefined)
    throw new Error('useDatabase is for screens under (app), which provide it.')
  return db
}
