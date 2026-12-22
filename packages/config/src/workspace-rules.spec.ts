import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

const APPS = ['backend', 'console', 'docs', 'mobile', 'site'] as const

const workspacesIn = (directory: string): readonly string[] =>
  readdirSync(join(ROOT, directory), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(ROOT, directory, entry.name))
    .filter((path) => existsSync(join(path, 'package.json')))

const tagsOf = (workspace: string): readonly string[] => {
  const path = join(workspace, 'turbo.json')
  if (!existsSync(path)) return []
  const { tags = [] } = JSON.parse(readFileSync(path, 'utf8')) as {
    readonly tags?: readonly string[]
  }
  return tags
}

/*
 * `turbo boundaries` passes a workspace with no tag, so a forgotten turbo.json
 * would silently switch off the rule against a package depending on an app.
 */
describe('workspace tags', () => {
  it.each(APPS)('%s is tagged app', (app) => {
    expect(tagsOf(join(ROOT, app))).toContain('app')
  })

  it('every package is tagged package', () => {
    const untagged = workspacesIn('packages').filter(
      (workspace) => !tagsOf(workspace).includes('package')
    )

    expect(untagged).toEqual([])
  })
})

describe('documentation', () => {
  it.each(['README.md', 'AGENTS.md'])(
    'every package and app has a %s',
    (file) => {
      const undocumented = [
        ...workspacesIn('packages'),
        ...APPS.map((app) => join(ROOT, app)),
      ].filter((workspace) => !existsSync(join(workspace, file)))

      expect(undocumented).toEqual([])
    }
  )
})
