import { getClerkInstance, useAuth } from '@clerk/expo'
import { useSyncExternalStore } from 'react'

import { downloadEverything } from '@/data-copy/share-data-copy'

import { createDownloads, type Download, type DownloadKind } from './downloads'
import { shareExport } from './share-export'

const downloads = createDownloads(() => getClerkInstance().user?.id)

const RUNS = { everything: downloadEverything, weeks: shareExport } as const

/** The Athlete's one download, running or just over, and how to start one. */
export const useDownloads = () => {
  const { userId } = useAuth()
  const latest = useSyncExternalStore(downloads.subscribe, downloads.latest)
  const mine: Download | undefined =
    latest?.userId === userId ? latest : undefined
  return {
    latest: mine,
    start: (kind: DownloadKind, today: Date) => {
      if (userId == null) return
      void downloads.start(kind, userId, (wanted) => RUNS[kind](today, wanted))
    },
  }
}

/** For the ref of the screen that shows them: a failure it showed is put away once it closes. */
export const forgetOnClose = () => downloads.forget
