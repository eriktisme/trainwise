import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

/** Words past which a README may shrink but not grow: about ten minutes of reading. */
const LONG_README = 2000

// Right in a README and in no file here: another tool's names, a name the code builds as it runs, and a file said not to exist.
const NOT_IN_THE_CODE: ReadonlySet<string> = new Set([
  'ASWebAuthenticationSession',
  'captureMessage',
  'cloudflare.config.ts',
  'ios.appleTeamId',
  'listWellnessRecords',
  'minimumSeconds',
  'pg_stat_statements',
  'short_distance_weight',
])

const IDENTIFIER = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\(.*\))?$/
// Two words joined, as in keptWeek, KeptWeek and KEPT_SHARE; a single word is as often a value or plain English.
const JOINED = /[a-z\d][A-Z]|[A-Za-z\d]_[A-Za-z\d]/
const PATH = /^[\w.()[\]-]+(?:\/[\w.()[\]-]+)*\/?$/
const FILE = /\w\.(?:css|js|json|md|mjs|sh|sql|ts|tsx|txt|yaml|yml)$/

/** Every file git tracks or would, by its path, and the words in all but the Markdown. */
export type Repository = {
  readonly paths: readonly string[]
  readonly words: ReadonlySet<string>
  readonly specs: string
}

const git = (...args: readonly string[]): string =>
  execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

const isIgnored = (path: string): boolean => {
  try {
    // The slash also matches a pattern for a folder that is not there yet.
    git('check-ignore', '--quiet', `${path}/`)
    return true
  } catch {
    return false
  }
}

const textOf = (path: string): string => readFileSync(join(ROOT, path), 'utf8')

export const readRepository = (): Repository => {
  const paths = git(
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard'
  )
    .split('\0')
    .filter((path) => path !== '' && existsSync(join(ROOT, path)))
  const code = paths.filter(
    (path) =>
      !/\.(?:md|png|webp|ttf)$|^pnpm-lock\.yaml$|^packages\/config\/src\/(?:readme|workspace)-rules/.test(
        path
      )
  )
  // A migration's folder, 20261207133652_sync_access, counts as sync_access.
  const words = new Set(
    paths.flatMap((path) => wordsOf(path.replaceAll(/\/\d+_/g, '/')))
  )
  const specs: string[] = []
  for (const path of code) {
    const text = textOf(path)
    for (const word of wordsOf(text)) words.add(word)
    if (/\.spec\.tsx?$/.test(path)) specs.push(text)
  }
  return { paths, words, specs: specs.join('\n') }
}

const wordsOf = (text: string): readonly string[] =>
  text.match(/[A-Za-z_$][\w$]*/g) ?? []

const spansIn = (markdown: string): readonly string[] =>
  Array.from(markdown.matchAll(/`([^`\n]+)`/g), ([, span = '']) => span)

const isPath = (span: string, { paths }: Repository): boolean =>
  PATH.test(span) &&
  (FILE.test(span) ||
    (span.includes('/') &&
      paths.some((path) => path.startsWith(`${span.split('/')[0]}/`))))

const isIdentifier = (span: string): boolean =>
  IDENTIFIER.test(span) && JOINED.test(span.replace(/\(.*/, ''))

const exists = (span: string, repository: Repository): boolean => {
  if (NOT_IN_THE_CODE.has(span)) return true
  if (isPath(span, repository)) {
    const path = `/${span.replace(/\/$/, '')}`
    return (
      repository.paths.some((file) => `/${file}/`.includes(`${path}/`)) ||
      isIgnored(span)
    )
  }
  if (isIdentifier(span))
    return span
      .replace(/\(.*/, '')
      .split('.')
      .every((name) => !JOINED.test(name) || repository.words.has(name))
  return span.includes(' ') && repository.specs.includes(span)
}

const isName = (span: string, repository: Repository): boolean =>
  isPath(span, repository) || isIdentifier(span)

/** The names and paths a README puts in backticks that no file here has. */
export const staleNames = (
  markdown: string,
  repository: Repository
): readonly string[] =>
  spansIn(markdown).filter(
    (span) => isName(span, repository) && !exists(span, repository)
  )

/**
 * The bullets under "Owner choices" that name no constant, file or test that
 * exists. One that names nothing at all passes while `before` holds it too, so
 * a list older than this rule is held to it line by line.
 */
export const unheldChoices = (
  markdown: string,
  before: string,
  repository: Repository
): readonly string[] => {
  const section = /^#+ Owner choices\n([\s\S]*?)(?=^#|(?![\s\S]))/m.exec(
    markdown
  )
  const choices = section?.[1]?.match(/^- .*(?:\n {2,}.*)*/gm) ?? []
  return choices.filter((choice) => {
    const spans = spansIn(choice)
    if (spans.some((span) => exists(span, repository))) return false
    const namesNothing = !spans.some(
      (span) => span.includes(' ') || isName(span, repository)
    )
    return !(namesNothing && before.includes(choice))
  })
}

/** READMEs by their path, as Markdown. */
export type Readmes = ReadonlyMap<string, string>

// Counted by letters and digits, so a table's borders and padding cost nothing.
const lengthOf = (markdown = ''): number =>
  markdown.match(/\S*[\p{L}\p{N}]\S*/gu)?.length ?? 0

const totalOf = (readmes: Readmes): number =>
  [...readmes.values()].reduce((total, text) => total + lengthOf(text), 0)

/**
 * The long READMEs that grew since `before`, and by how much. A long one at a
 * new path was moved or split off, so it passes when the READMEs together did
 * not grow.
 */
export const grownReadmes = (
  now: Readmes,
  before: Readmes
): readonly string[] =>
  [...now].flatMap(([path, text]) => {
    const words = lengthOf(text)
    const old = before.get(path)
    if (words <= LONG_README || words <= lengthOf(old)) return []
    if (old === undefined && totalOf(now) <= totalOf(before)) return []
    return [`${path}: ${words} words, was ${lengthOf(old)}`]
  })

const isReadme = (path: string): boolean => /(?:^|\/)README\.md$/.test(path)

export const readmesNow = ({ paths }: Repository): Readmes =>
  new Map(paths.filter(isReadme).map((path) => [path, textOf(path)]))

/** The READMEs where this branch left master; on master itself, the ones it has. */
export const readmesAtMergeBase = (now: Readmes): Readmes => {
  let base: string
  try {
    base = git('merge-base', 'HEAD', 'origin/master').trim()
  } catch (cause) {
    throw new Error(
      'No merge base with origin/master to compare the READMEs with: run git fetch origin master, or check out with fetch-depth 0.',
      { cause }
    )
  }
  const then = git('ls-tree', '-r', '--name-only', base)
    .split('\n')
    .filter(isReadme)
  // CI's checkout fetches an old file only when it is read, so an unchanged one is read from disk.
  const changed = new Set(
    git('diff', '--name-only', '--no-renames', base).split('\n')
  )
  return new Map(
    then.map((path) => [
      path,
      (changed.has(path) ? undefined : now.get(path)) ??
        git('show', `${base}:${path}`),
    ])
  )
}
