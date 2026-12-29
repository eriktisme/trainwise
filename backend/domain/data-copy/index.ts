import { DATA_COPY_END, DATA_COPY_VERSION } from '@repo/contracts'

import { athletesCopier } from '@/domain/contexts/athletes'
import { coachingCopier } from '@/domain/contexts/coaching'
import { planningCopier } from '@/domain/contexts/planning'
import { providersCopier } from '@/domain/contexts/providers'
import { syncCopier } from '@/domain/contexts/sync'
import { trainingCopier } from '@/domain/contexts/training'
import { wellnessCopier } from '@/domain/contexts/wellness'
import type { AthleteScope } from '@/domain/db/connection'
import type { Copier, PageEnd } from '@/domain/db/copier'

/** Every context's copier, by the name the Data Copy groups its tables under. */
export const COPIERS: Readonly<Record<string, Copier>> = {
  athletes: athletesCopier,
  planning: planningCopier,
  training: trainingCopier,
  wellness: wellnessCopier,
  coaching: coachingCopier,
  providers: providersCopier,
  sync: syncCopier,
}

/** Runs `work` in one transaction for the Athlete, as whoever asks for the copy may act for them. */
type AsAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) => Promise<T>

// Enough that small tables share a transaction, and little enough that a Worker never holds much of a long history.
const PART_LENGTH = 1_000_000

/**
 * The Athlete's Data Copy as one JSON document, in parts to be sent as they
 * are asked for. Each part is read in a transaction of its own, so a phone
 * that receives slowly holds none open, and no erasure waits for it. It ends
 * with DATA_COPY_END only once every row is in it.
 */
export async function* dataCopy(
  asAthlete: AsAthlete,
  { emails, now }: { readonly emails: readonly string[]; readonly now: Date }
): AsyncGenerator<string> {
  const tables = Object.entries(COPIERS).flatMap(([context, copier]) =>
    copier.map((table, index) => ({
      table,
      opens: `${index === 0 ? `${JSON.stringify(context)}:{\n` : ''}${JSON.stringify(table.title)}:[`,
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
        const { rows, end } = await current.table.page(athlete, after)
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
