import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  grownReadmes,
  readmesAtMergeBase,
  readmesNow,
  readRepository,
  type Repository,
  staleNames,
  unheldChoices,
} from './readme-rules'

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

describe('READMEs', () => {
  const repository = readRepository()
  const now = readmesNow(repository)
  const before = readmesAtMergeBase(now)
  const allBefore = [...before.values()].join('\n')

  it.each([...now])('%s names only what exists', (_path, markdown) => {
    expect(
      staleNames(markdown, repository),
      "Nothing here has these names. Correct each or delete its sentence; another tool's name joins NOT_IN_THE_CODE in packages/config/src/readme-rules.ts."
    ).toEqual([])
  })

  it.each([...now])(
    '%s says what holds each Owner choice',
    (_path, markdown) => {
      expect(
        unheldChoices(markdown, allBefore, repository),
        'End each line under "Owner choices" with the constant, file or test title that holds it, in backticks.'
      ).toEqual([])
    }
  )

  it('no long README grows', () => {
    expect(
      grownReadmes(now, before),
      'A README over 2,000 words may not grow. Say what the code does in its names, types and tests, and a reason in the comment on its line. For a rule that belongs here, delete a sentence that repeats the code, or give the part its own README beside its code.'
    ).toEqual([])
  })
})

describe('README rules', () => {
  const repository: Repository = {
    paths: ['backend/domain/spend.ts'],
    words: new Set(['SPEND_CAP', 'holdSpend', 'Sentry']),
    specs: "it('refuses a turn past the cap', () => {})",
  }
  const long = (words: number) => 'word '.repeat(words)

  it('find a renamed name or a moved file, and leave the rest alone', () => {
    const markdown = [
      '`SPEND_CAP` `holdSpend(athlete)` `domain/spend.ts` `backend/domain/`',
      '`holdsSpend` `Sentry.captureThing` `domain/cap.ts` `backend/caps`',
      '`pnpm tests` `coach off` `Europe/Amsterdam` `@repo/ui` `next/font` `10`',
      '`backend/.env`',
      '```ts\nnewThing()\n```',
    ].join('\n')

    expect(staleNames(markdown, repository)).toEqual([
      'holdsSpend',
      'Sentry.captureThing',
      'domain/cap.ts',
      'backend/caps',
    ])
  })

  it('hold an Owner choice to something that exists, unless it is an old line that names nothing', () => {
    const old = '- At most two hard days.'
    const held = [
      '- $10 a month (`SPEND_CAP`).',
      '- Never past it.\n  Held by `refuses a turn past the cap`.',
    ]
    const unheld = [
      '- One model (`COACH_MODEL`).',
      '- Never twice (`refuses a second turn`).',
      '- No rest.',
    ]
    const markdown = `## Owner choices\n\n${[old, ...held, ...unheld].join('\n')}\n\n## Next\n\n- Not a choice.\n`

    expect(unheldChoices(markdown, `${old}\n${unheld[0]}`, repository)).toEqual(
      unheld
    )
  })

  it('let a short README grow, a long one shrink, move or split, and no long one grow', () => {
    const before = new Map([
      ['a', long(5000)],
      ['b', long(100)],
    ])
    const grown = (...now: readonly (readonly [string, number])[]) =>
      grownReadmes(
        new Map(now.map(([path, words]) => [path, long(words)])),
        before
      )

    expect(grown(['a', 5000], ['b', 2000], ['new', 2000])).toEqual([])
    expect(grown(['moved', 5000], ['b', 100])).toEqual([])
    expect(grown(['a', 2500], ['split', 2500], ['b', 100])).toEqual([])
    expect(grown(['a', 2500], ['b', 2500])).toEqual(['b: 2500 words, was 100'])
    expect(grown(['a', 5001], ['b', 2001], ['new', 2001])).toEqual([
      'a: 5001 words, was 5000',
      'b: 2001 words, was 100',
      'new: 2001 words, was 0',
    ])
  })
})
