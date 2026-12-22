import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

import { AthleteExport } from '@repo/contracts'

/** Where the Export is asked for, unless TRAINWISE_API_URL names another, such as the local API. */
export const DEPLOYED_API_URL = 'https://api.trainwise.dev'

const nearestExisting = (path: string): string =>
  existsSync(path) ? path : nearestExisting(dirname(path))

const git = (cwd: string, ...args: string[]) =>
  spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })

/*
 * Whether git would offer to commit a file at `path`: inside a working tree
 * and not ignored. The Export holds a person's training, so it never lands
 * where a commit could carry it, while an ignored folder, such as the
 * owner's `.private/`, which `.git/info/exclude` keeps out, is fine.
 */
export const gitWouldTrack = (path: string): boolean => {
  const target = resolve(path)
  const cwd = nearestExisting(dirname(target))
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree')
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') return false
  return git(cwd, 'check-ignore', '--quiet', '--no-index', target).status !== 0
}

export type Exported =
  | { readonly ok: true; readonly weeks: number; readonly path: string }
  | { readonly ok: false; readonly why: string }

/**
 * Fetches the Export of the Weeks holding `from` to `to` with an Export
 * Token, checks it against the contract, and writes it to `out`, readable
 * by its owner alone. It writes nothing when anything fails.
 */
export const exportWeeks = async (options: {
  readonly apiUrl: string
  readonly token: string
  readonly from: string
  readonly to: string
  readonly out: string
}): Promise<Exported> => {
  if (gitWouldTrack(options.out))
    return {
      ok: false,
      why: `${options.out} is in a git repository and not ignored; write the Export outside it.`,
    }
  const url = new URL('/v1/export', options.apiUrl)
  url.searchParams.set('from', options.from)
  url.searchParams.set('to', options.to)
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${options.token}` },
    })
  } catch {
    return { ok: false, why: `TrainWise did not answer at ${url.origin}.` }
  }
  if (response.status === 401)
    return {
      ok: false,
      why: 'TrainWise refused the token: it is deleted, replaced or past its 90 days. Make or renew one in the app.',
    }
  if (!response.ok)
    return { ok: false, why: `TrainWise answered ${response.status}.` }
  const parsed = AthleteExport.safeParse(await response.json())
  if (!parsed.success)
    return { ok: false, why: 'The Export does not match its contract.' }
  const path = resolve(options.out)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(parsed.data, null, 2)}\n`, {
    mode: 0o600,
  })
  return { ok: true, weeks: parsed.data.weeks.length, path }
}
