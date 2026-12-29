import { describe, expect, it } from 'vitest'

import type { NotCopied } from '@/data-copy/data-copy'

import { createDownloads, type RunDownload } from './downloads'

const nothing = (): void => undefined

/** A download that ends when told, and says whether it was still wanted then. */
const held = () => {
  let end: (failure?: NotCopied) => void = nothing
  let runs = 0
  let shared: boolean | undefined
  const run: RunDownload = async (wanted) => {
    runs += 1
    const failure = await new Promise<NotCopied | undefined>((resolve) => {
      end = resolve
    })
    shared = wanted()
    return failure
  }
  return {
    run,
    end: (failure?: NotCopied) => end(failure),
    runs: () => runs,
    shared: () => shared,
  }
}

describe('downloading a file', () => {
  it('runs one at a time, and a screen opened meanwhile sees it until it is over', async () => {
    const downloads = createDownloads(() => 'user_a')
    const first = held()
    const second = held()

    const over = downloads.start('everything', 'user_a', first.run)
    await downloads.start('weeks', 'user_a', second.run)

    expect(second.runs()).toBe(0)
    expect(downloads.latest()).toMatchObject({
      kind: 'everything',
      running: true,
    })
    downloads.forget()
    first.end('failed')
    await over
    expect(first.shared()).toBe(true)
    expect(downloads.latest()).toMatchObject({
      running: false,
      failure: 'failed',
    })
  })

  it('shares nothing of a User who signed out, and leaves the next one’s download alone', async () => {
    let signedIn = 'user_a'
    const downloads = createDownloads(() => signedIn)
    const left = held()
    const next = held()

    const over = downloads.start('everything', 'user_a', left.run)
    signedIn = 'user_b'
    void downloads.start('everything', 'user_b', next.run)
    left.end()
    await over

    expect(left.shared()).toBe(false)
    expect(downloads.latest()).toMatchObject({
      userId: 'user_b',
      running: true,
    })
  })
})
