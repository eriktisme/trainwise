import type { NotCopied } from '@/data-copy/data-copy'

/** Everything TrainWise keeps, or the Export of the Athlete's Weeks. */
export type DownloadKind = 'everything' | 'weeks'

export interface Download {
  readonly kind: DownloadKind
  readonly userId: string
  readonly running: boolean
  /** Why nothing was shared, once it is over. */
  readonly failure?: NotCopied
}

/** Downloads and shares a file; it asks `wanted` before the share sheet opens. */
export type RunDownload = (
  wanted: () => boolean
) => Promise<NotCopied | undefined>

/**
 * The one download the app runs at a time, kept outside any screen, so
 * leaving the screen neither stops it nor hides it from the screen once
 * opened again. Only the User who asked sees it, and once they are no longer
 * signed in its file is not shared.
 */
export const createDownloads = (signedInAs: () => string | undefined) => {
  let latest: Download | undefined
  const listeners = new Set<() => void>()
  const settle = (next: Download | undefined) => {
    latest = next
    for (const listener of listeners) listener()
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    latest: () => latest,
    /** Starts a download, unless this User has one running. */
    start: async (
      kind: DownloadKind,
      userId: string,
      run: RunDownload
    ): Promise<void> => {
      if (latest?.running === true && latest.userId === userId) return
      const mine: Download = { kind, userId, running: true }
      settle(mine)
      const failure = await run(
        () => latest === mine && signedInAs() === userId
      ).catch((): NotCopied => 'failed')
      if (latest === mine) settle({ ...mine, running: false, failure })
    },
    /** Puts away why the last one failed, once the Athlete has seen it. */
    forget: () => {
      if (latest?.running === false) settle(undefined)
    },
  }
}
