/** One person's file, freshly opened: `ready` settles once its tables match this build. */
export interface OpenedFile<Db> {
  readonly db: Db
  readonly ready: Promise<unknown>
  readonly close: () => void
}

interface Entry<Db> {
  readonly file: OpenedFile<Db>
  readonly ready: Promise<Db>
  readonly onClose: (() => void)[]
}

// One file per person, so someone signing in on a phone another person used never sees their data.
export const fileName = (userId: string): string => `trainwise-${userId}.db`

/**
 * The phone's databases, one file per person, each opened once while they
 * are signed in. Closing one stops the work tied to it and keeps the file,
 * so the same person signing in again finds their changes still waiting;
 * only erasing their account deletes it.
 */
export const phoneDatabases = <Db>(
  open: (name: string) => OpenedFile<Db>,
  remove: (name: string) => void,
  report: (error: unknown) => void
) => {
  const opened = new Map<string, Entry<Db>>()
  const paused = new Set<string>()

  const close = (userId: string): void => {
    const entry = opened.get(userId)
    if (entry === undefined) return
    opened.delete(userId)
    paused.delete(userId)
    entry.onClose.forEach((stop) => stop())
    entry.file.close()
  }

  return {
    /** The person's database, opened once; `onReady` runs once it matches this build's tables. */
    open: (userId: string, onReady: (db: Db) => void): Promise<Db> => {
      const existing = opened.get(userId)
      if (existing !== undefined) return existing.ready
      const file = open(fileName(userId))
      const entry: Entry<Db> = {
        file,
        onClose: [],
        ready: file.ready.then(
          () => {
            if (opened.get(userId) === entry) onReady(file.db)
            return file.db
          },
          (error: unknown) => {
            // Forgotten, so trying again opens again rather than repeating this failure.
            if (opened.get(userId) === entry) close(userId)
            throw error
          }
        ),
      }
      opened.set(userId, entry)
      return entry.ready
    },
    close,
    /** Stops the work tied to the person's database, such as syncing, and keeps it open for the screens showing it. */
    pause: (userId: string): void => {
      const entry = opened.get(userId)
      if (entry === undefined || paused.has(userId)) return
      paused.add(userId)
      entry.onClose.splice(0).forEach((stop) => stop())
    },
    /** The person's database, once, if `pause` stopped its work, for the caller to start it again. */
    resume: (userId: string): Db | undefined => {
      if (!paused.delete(userId)) return undefined
      return opened.get(userId)?.file.db
    },
    /** Closes the person's database and deletes its file, once their account is erased. */
    forget: (userId: string): void => {
      close(userId)
      // The account is gone either way, so a file that would not delete is reported, not shown.
      try {
        remove(fileName(userId))
      } catch (error) {
        report(error)
      }
    },
    /** Runs `stop` when the database closes, or at once if it already has, for work tied to it such as sending. */
    onClose: (db: Db, stop: () => void): void => {
      for (const entry of opened.values())
        if (entry.file.db === db) {
          entry.onClose.push(stop)
          return
        }
      stop()
    },
  }
}
