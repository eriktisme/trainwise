import { DATA_COPY_END, DATA_COPY_VERSION } from '@repo/contracts'

import { athletesCopier } from '@/domain/contexts/athletes'
import { coachingCopier } from '@/domain/contexts/coaching'
import { planningCopier } from '@/domain/contexts/planning'
import { providersCopier } from '@/domain/contexts/providers'
import { syncCopier } from '@/domain/contexts/sync'
import { trainingCopier } from '@/domain/contexts/training'
import { wellnessCopier } from '@/domain/contexts/wellness'
import { CONSOLE_NOTE, consoleCopier } from '@/domain/console'
import type { AthleteScope } from '@/domain/db/connection'
import type { Copier, PageEnd } from '@/domain/db/copier'
import { SUPPORT_NOTE, supportCopier } from '@/domain/support'

/** Every context's copier, by the name the Data Copy groups its tables under. */
export const COPIERS: Readonly<Record<string, Copier>> = {
  athletes: athletesCopier,
  planning: planningCopier,
  training: trainingCopier,
  wellness: wellnessCopier,
  coaching: coachingCopier,
  providers: providersCopier,
  sync: syncCopier,
  support: supportCopier,
  console: consoleCopier,
}

/** What a context's part says in plain words before its tables. */
const NOTES: Readonly<Record<string, string>> = {
  support: SUPPORT_NOTE,
  console: CONSOLE_NOTE,
}

/** Runs `work` in one transaction for the Athlete, as whoever asks for the copy may act for them. */
type AsAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) => Promise<T>

// Enough that small tables share a transaction, and little enough that a Worker never holds much of a long history.
const PART_LENGTH = 1_000_000

const opening = (context: string): string => {
  const note = NOTES[context]
  return `${JSON.stringify(context)}:{\n${note === undefined ? '' : `"note":${JSON.stringify(note)},\n`}`
}

/**
 * The Athlete's Data Copy as one JSON document, in parts to be sent as they
 * are asked for. Each part is read in a transaction of its own, so a phone
 * that receives slowly holds none open, and no erasure waits for it. It ends
 * with DATA_COPY_END only once every row is in it.
 */
export async function* dataCopy(
  asAthlete: AsAthlete,
  {
    emails,
    verified,
    now,
  }: {
    readonly emails: readonly string[]
    /** Those of `emails` the User has proved theirs, in lower case, asked of Clerk for this copy. */
    readonly verified: readonly string[]
    readonly now: Date
  }
): AsyncGenerator<string> {
  const tables = Object.entries(COPIERS).flatMap(([context, copier]) =>
    copier.map((table, index) => ({
      table,
      opens: `${index === 0 ? opening(context) : ''}${JSON.stringify(table.title)}:[`,
      closes: index === copier.length - 1 ? ']},\n' : '],\n',
    }))
  )
  let at = 0
  let after: PageEnd | undefined
  let part = `${JSON.stringify({
    version: DATA_COPY_VERSION,
    copiedAt: now.toISOString(),
    emails,
  }).slice(0, -1)},\n`

  while (at < tables.length) {
    part += await asAthlete(async (athlete) => {
      let text = ''
      for (
        let current = tables[at];
        current !== undefined && text.length < PART_LENGTH;
        current = tables[at]
      ) {
        const { rows, end } = await current.table.page(athlete, after, verified)
        if (after === undefined) text += current.opens
        else if (rows.length > 0) text += ',\n'
        text += rows.map((row) => JSON.stringify(row)).join(',\n')
        if (end === undefined) {
          text += current.closes
          at += 1
        }
        after = end
      }
      return text
    })
    yield part
    part = ''
  }
  yield DATA_COPY_END
}
