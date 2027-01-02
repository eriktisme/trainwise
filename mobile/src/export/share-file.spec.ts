import { expect, it, vi } from 'vitest'

import { fileToShare } from './share-file'

// The phone's file system, as paths alone.
const paths = vi.hoisted(() => new Set<string>())

vi.mock('expo-sharing', () => ({}))
vi.mock('expo-crypto', async () => ({
  randomUUID: (await import('node:crypto')).randomUUID,
}))
vi.mock('expo-file-system', () => {
  class Entry {
    readonly uri: string
    constructor(parent: Entry | string, name: string) {
      this.uri = `${typeof parent === 'string' ? parent : parent.uri}/${name}`
    }
    get exists() {
      return paths.has(this.uri)
    }
    create() {
      paths.add(this.uri)
    }
    delete() {
      for (const path of paths)
        if (path.startsWith(this.uri)) paths.delete(path)
    }
  }
  return { Directory: Entry, File: Entry, Paths: { cache: 'cache' } }
})

it('removes one share without touching another of the same name', () => {
  const first = fileToShare('trainwise-everything-2026-12-29.json')
  const second = fileToShare('trainwise-everything-2026-12-29.json')

  first.remove()

  expect(first.file.exists).toBe(false)
  expect(second.file.exists).toBe(true)
})
