import type { HevyExerciseTemplate } from '../domain/exercise-list'
import {
  type AskHevyPorts,
  askHevy,
  type HevyAnswer,
  type HevyApi,
  type HevyKey,
  hevyKey,
} from './ask-hevy'

export interface SyncExerciseListPorts extends AskHevyPorts {
  readonly hevy: Pick<HevyApi, 'exerciseTemplates'>
  /** Replaces the Athlete's copy, only while the Connection made at `connectedAt` still stands. */
  readonly write: (
    connectedAt: Date,
    templates: readonly HevyExerciseTemplate[]
  ) => Promise<void>
}

// A hundred a page, so 2,000 exercises: Hevy's built-in list is a few hundred, and past this the rest wait for the next read.
const MOST_PAGES = 20

/** What a read came to; only `synced` changed anything, and only `unavailable` is worth trying again. */
export type SyncingExerciseList =
  | { readonly outcome: 'synced'; readonly exercises: number }
  | Exclude<HevyKey, { outcome: 'opened' }>
  | Exclude<HevyAnswer<unknown>, { outcome: 'answered' | 'missing' }>

/*
 * Copies the Athlete's Exercise List from Hevy, built-in and custom
 * exercises alike, replacing the copy whole, so one deleted in Hevy goes
 * too. A read that fails partway keeps the copy as it was.
 */
export const syncExerciseList = async (
  ports: SyncExerciseListPorts
): Promise<SyncingExerciseList> => {
  const key = await hevyKey(ports)
  if (key.outcome !== 'opened') return key
  const templates: HevyExerciseTemplate[] = []
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const answer = await askHevy(
      key,
      ports.hevy.exerciseTemplates(key.accessToken, page)
    )
    if (answer.outcome === 'missing') break
    if (answer.outcome !== 'answered') return answer
    templates.push(...answer.value.templates)
    if (page >= answer.value.pageCount) break
  }
  // Hevy names each once; a repeat across pages, as a list changing while read can give, is kept once.
  const unique = [...new Map(templates.map((each) => [each.id, each])).values()]
  await ports.write(key.connection.connectedAt, unique)
  return { outcome: 'synced', exercises: unique.length }
}
