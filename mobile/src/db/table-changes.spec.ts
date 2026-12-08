import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'

import { type TableChange, watchTables } from './table-changes'

describe('watchTables', () => {
  it('hears of a change in a database opened through a symlink, as an iPhone opens the app’s files, so a screen shows it', () => {
    // On an iPhone the app's files sit under /var, which leads to /private/var.
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'table-changes-')))
    mkdirSync(join(root, 'private'))
    symlinkSync(join(root, 'private'), join(root, 'var'))
    const raw = new Database(join(root, 'var', 'phone.db'))
    const listeners = new Set<(change: TableChange) => void>()
    let changes = 0

    watchTables(
      { getAllSync: <T>(source: string) => raw.prepare(source).all() as T[] },
      new Set(['athlete_profile']),
      (listener) => {
        listeners.add(listener)
        return { remove: () => listeners.delete(listener) }
      },
      () => {
        changes += 1
      }
    )
    raw.close()
    // SQLite's update hook names the file with every symlink followed.
    for (const listener of listeners)
      listener({
        databaseFilePath: join(root, 'private', 'phone.db'),
        tableName: 'athlete_profile',
      })

    expect(changes).toBe(1)
  })
})
