import { globSync, readFileSync } from 'node:fs'
import { inspect } from 'node:util'

import { Stage } from 'alchemy/Stage'
import type { Stack, StackSpec } from 'alchemy/Stack'
import { StackContext } from 'alchemy/StackContext'
import * as ConfigProvider from 'effect/ConfigProvider'
import * as Effect from 'effect/Effect'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import manifest from '../dev-env'
import api from '../workers/api/wrangler.json' with { type: 'json' }
import consoleApi from '../workers/console/wrangler.json' with { type: 'json' }
import isolation from '../workers/isolation/wrangler.json' with { type: 'json' }
import jobs from '../workers/jobs/wrangler.json' with { type: 'json' }
import support from '../workers/support/wrangler.json' with { type: 'json' }

// The stack's program alone: its providers and its state store reach the network.
vi.mock('alchemy', async (original) => ({
  ...(await original<typeof import('alchemy')>()),
  Stack: (_name: string, _options: unknown, program: unknown) => program,
}))

const ROOT = `${import.meta.dirname}/../..`

interface WranglerConfig {
  readonly vars: Record<string, string>
  readonly services?: readonly { binding: string }[]
  readonly ratelimits?: readonly { name: string }[]
  readonly workflows?: readonly { binding: string }[]
  readonly queues?: { readonly producers: readonly { binding: string }[] }
  readonly durable_objects?: { readonly bindings: readonly { name: string }[] }
}

const WORKERS: readonly {
  worker: 'api' | 'jobs' | 'console' | 'isolation' | 'support'
  deployed: string
  config: WranglerConfig
}[] = [
  { worker: 'api', deployed: 'api', config: api },
  { worker: 'jobs', deployed: 'jobs', config: jobs },
  { worker: 'console', deployed: 'console-api', config: consoleApi },
  { worker: 'isolation', deployed: 'isolation', config: isolation },
  { worker: 'support', deployed: 'support', config: support },
]

/** What a deploy to prod would ask for, and every setting it reads on the way; nothing leaves the machine. */
const deployedStack = async () => {
  const read = new Set<string>()
  const settings = ConfigProvider.make((path) => {
    const name = path.join('_')
    read.add(name)
    // Shaped like a URL, since some settings must be one.
    return Effect.succeed(ConfigProvider.makeValue(`config:${name}`))
  })
  const stack: Omit<StackSpec, 'output'> = {
    name: 'TrainWise',
    stage: 'prod',
    resources: {},
    bindings: {},
    actions: {},
  }
  const program = (await import('../alchemy.run'))
    .default as unknown as Effect.Effect<unknown, unknown, Stack | Stage>
  await Effect.runPromise(
    program.pipe(
      Effect.provideService(StackContext, stack),
      Effect.provideService(Stage, 'prod'),
      Effect.provide(ConfigProvider.layer(settings))
    )
  )
  return { stack, read: [...read] }
}

/** The names a deployed Worker finds in its env. */
const envOf = (
  { stack }: Awaited<ReturnType<typeof deployedStack>>,
  worker: string
) => (stack.bindings[worker] ?? []).map(({ sid }) => sid)

const missing = (wanted: readonly string[], from: readonly string[]) =>
  wanted.filter((name) => !from.includes(name))

describe("the Workers' settings", () => {
  let deployed: Awaited<ReturnType<typeof deployedStack>>
  beforeAll(async () => {
    deployed = await deployedStack()
  })

  it.each(WORKERS)(
    'gives the $worker Worker the same settings in wrangler.json, alchemy.run.ts and dev-env.ts',
    async ({ worker, deployed: id, config }) => {
      const inWrangler = [
        ...Object.keys(config.vars),
        ...(config.services ?? []).map(({ binding }) => binding),
        ...(config.ratelimits ?? []).map(({ name }) => name),
        ...(config.workflows ?? []).map(({ binding }) => binding),
        ...(config.queues?.producers ?? []).map(({ binding }) => binding),
        ...(config.durable_objects?.bindings ?? []).map(({ name }) => name),
      ]
      // Hyperdrive exists only in Cloudflare; locally the Worker takes DATABASE_URL instead.
      const inAlchemy = envOf(deployed, id).filter(
        (name) => !name.endsWith('HYPERDRIVE')
      )
      const service = manifest.services[worker] as unknown as {
        bindings: (context: unknown) => Promise<Record<string, string>>
      }
      // Every setting a spec may pass, set, so nothing optional is left out and backend/.env is never read.
      const inDevEnv = Object.keys(
        await service.bindings({
          addressOf: async () => '127.0.0.1:1',
          settings: new Proxy(
            { intervals: 'fake' },
            { get: (_, name) => String(name) }
          ),
        })
      )
      // Any other value in wrangler.json is the local one.
      const setLocally = Object.entries(config.vars)
        .filter(([, value]) => value === '' || value === 'production')
        .map(([name]) => name)

      expect({
        'alchemy.run.ts lacks': missing(inWrangler, inAlchemy),
        'wrangler.json lacks': missing([...inAlchemy, ...inDevEnv], inWrangler),
        'dev-env.ts lacks': missing(setLocally, inDevEnv),
      }).toEqual({
        'alchemy.run.ts lacks': [],
        'wrangler.json lacks': [],
        'dev-env.ts lacks': [],
      })
    }
  )

  // These two have no wrangler.json: their own code says what they need.
  it.each(['console', 'site'])(
    'gives the %s website what its code reads from env',
    (website) => {
      const code = globSync(`${ROOT}/${website}/{src,worker}/**/*.ts`)
        .filter((path) => !path.endsWith('.spec.ts'))
        .map((path) => readFileSync(path, 'utf8'))
        .join('\n')
      const reads = [
        ...code.matchAll(/\benv(?: as [^)]+\))?\.([A-Z][A-Z_]+)/g),
      ].map(([, name = '']) => name)

      expect(reads).not.toEqual([])
      expect(
        // vinext adds ASSETS itself, and Vite DEV.
        missing(reads, [...envOf(deployed, website), 'ASSETS', 'DEV'])
      ).toEqual([])
    }
  )

  it('passes every setting the deploy reads in deploy.yml', () => {
    const [, step = ''] = readFileSync(
      `${ROOT}/.github/workflows/deploy.yml`,
      'utf8'
    ).split('run: pnpm exec alchemy deploy')
    const passed = [
      ...step.matchAll(/^ +([A-Z_]+): \$\{\{ (?:vars|secrets)\.\1 \}\}$/gm),
    ].map(([, name = '']) => name)

    expect(missing(deployed.read, passed)).toEqual([])
  })

  it('deploys the same whatever the order of the lists in wrangler.json', async () => {
    vi.resetModules()
    vi.doMock('../workers/jobs/wrangler.json', () => ({
      default: {
        ...jobs,
        workflows: jobs.workflows.toReversed(),
        queues: {
          ...jobs.queues,
          consumers: jobs.queues.consumers.toReversed(),
        },
      },
    }))
    vi.doMock('../workers/api/wrangler.json', () => ({
      default: { ...api, services: api.services.toReversed() },
    }))
    const reordered = await deployedStack()

    const described = ({ stack }: typeof deployed) =>
      inspect(
        [
          stack.bindings,
          Object.entries(stack.resources).map(([id, { Props }]) => [id, Props]),
        ],
        { depth: null }
      )
    expect(described(reordered)).toBe(described(deployed))
  })
})
