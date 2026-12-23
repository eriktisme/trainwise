import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import mdx from '@mdx-js/rollup'
import rehypeSlug from 'rehype-slug'
import remarkFrontmatter from 'remark-frontmatter'
import remarkGfm from 'remark-gfm'
import type { Plugin } from 'vite'
import { parse } from 'yaml'
import { z } from 'zod'

import { shareImage } from './share-image'
import { ArticleMeta, EntryMeta, Season } from './src/content/schema'
import { seasonProblems, today, weekOf } from './src/content/season'

const ID = 'virtual:content'
const RESOLVED = `\0${ID}`
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/
const WORDS_A_MINUTE = 220
// The other addresses under /articles and /season-log.
const TAKEN = new Set(['confirmed'])
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

const check = <T>(schema: z.ZodType<T>, value: unknown, path: string): T => {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  throw new Error(`${path}: ${z.prettifyError(result.error)}`)
}

interface Page<Meta> {
  readonly slug: string
  readonly path: string
  readonly meta: Meta
  readonly words: number
}

const pagesIn = <Meta extends { date: string; status: string }>(
  folder: string,
  schema: z.ZodType<Meta>,
  drafts: boolean
): readonly Page<Meta>[] =>
  (existsSync(folder) ? readdirSync(folder) : [])
    .filter((file) => file.endsWith('.mdx'))
    .map((file) => {
      const path = join(folder, file)
      const slug = file.slice(0, -'.mdx'.length)
      if (!SLUG.test(slug) || TAKEN.has(slug))
        throw new Error(`${path}: its name cannot be an address`)
      const source = readFileSync(path, 'utf8')
      const [head = '', yaml = ''] = FRONTMATTER.exec(source) ?? []
      return {
        slug,
        path,
        meta: check(schema, parse(yaml), path),
        words: source.slice(head.length).split(/\s+/).filter(Boolean).length,
      }
    })
    .filter(({ meta }) => drafts || meta.status === 'published')
    .toSorted((a, b) => b.meta.date.localeCompare(a.meta.date))

/** The articles and the season log as a module. A draft is left out of it whole, so its words never reach a build. */
const contentModule = async (
  root: string,
  drafts: boolean
): Promise<string> => {
  const articles = pagesIn(join(root, 'articles'), ArticleMeta, drafts)
  const log = join(root, 'season-log')
  const entries = pagesIn(log, EntryMeta, drafts)
  const seasonPath = join(log, 'season.yaml')
  const season =
    entries.length === 0
      ? undefined
      : check(Season, parse(readFileSync(seasonPath, 'utf8')), seasonPath)
  if (season !== undefined) {
    const problems = seasonProblems(
      season,
      entries.map(({ meta }) => meta),
      today()
    )
    if (problems.length > 0)
      throw new Error(`${seasonPath}: ${problems.join('; ')}`)
  }

  const imports: string[] = []
  const use = (path: string): string => {
    const name = `m${imports.length}`
    imports.push(`import ${name} from ${JSON.stringify(path)}`)
    return name
  }
  const share = async (
    slug: string,
    title: string,
    kicker: string,
    screenshot: string
  ) => use(`${await shareImage(slug, title, kicker, screenshot)}?url&no-inline`)
  const page = async (
    { slug, path, meta }: Page<ArticleMeta | EntryMeta>,
    folder: string,
    kicker: string,
    more: object = {}
  ) =>
    `{...${JSON.stringify({ ...meta, ...more, slug })}, Body: ${use(path)}, share: ${await share(slug, meta.title, kicker, join(folder, meta.screenshot))}}`

  const articleCode: string[] = []
  for (const article of articles)
    articleCode.push(
      await page(article, join(root, 'articles'), 'TrainWise', {
        minutes: Math.max(1, Math.ceil(article.words / WORDS_A_MINUTE)),
      })
    )
  const entryCode: string[] = []
  for (const entry of entries)
    entryCode.push(
      await page(
        entry,
        log,
        `Season log, week ${season === undefined ? '' : weekOf(season, entry.meta.week)}`
      )
    )
  const seasonCode =
    season === undefined
      ? 'undefined'
      : `{...${JSON.stringify(season)}, share: ${await share('season-log', season.title, 'Season log', join(log, season.screenshot))}}`

  return [
    ...imports,
    `export const articles = [${articleCode.join(', ')}]`,
    `export const entries = [${entryCode.join(', ')}]`,
    `export const season = ${seasonCode}`,
  ].join('\n')
}

export const content = ({
  root,
  drafts,
}: {
  readonly root: string
  readonly drafts: boolean
}): Plugin[] => [
  {
    ...(mdx({
      remarkPlugins: [remarkFrontmatter, remarkGfm],
      rehypePlugins: [rehypeSlug],
    }) as Plugin),
    enforce: 'pre',
  },
  {
    name: 'site:content',
    resolveId: (id) => (id === ID ? RESOLVED : undefined),
    load: (id) => (id === RESOLVED ? contentModule(root, drafts) : undefined),
    configureServer: (server) => {
      server.watcher.add(root)
    },
    hotUpdate({ file, modules }) {
      if (!file.startsWith(root)) return undefined
      const module = this.environment.moduleGraph.getModuleById(RESOLVED)
      return module === undefined ? modules : [...modules, module]
    },
  },
]
