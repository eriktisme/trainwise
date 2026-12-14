import Anthropic from '@anthropic-ai/sdk'
import type { AskCoach, CoachEnding } from '@repo/contracts'

import { todayOf } from '@/domain/contexts/planning'
import { eraserOf } from '@/domain/db/eraser'

import { askCoach as ask } from './app/ask-coach'
import type { CoachPorts, Emit } from './app/ports'
import { type AsAthlete, postgresCoachTurns } from './adapters/postgres'
import { turns } from './adapters/tables'
import { coachTools } from './adapters/tools'

export type { AsAthlete } from './adapters/postgres'
export { ToolFailed } from './app/ask-coach'
export type { CoachPorts, Emit } from './app/ports'
export { SPEND_CAP, SpendNearCap } from './domain/spend'
export {
  coachTurnsSettledAfter,
  type SettledPosition,
  type SettledTurns,
} from './queries/turns'

/** Where the Coach reaches Claude: Cloudflare AI Gateway's Anthropic endpoint deployed, a fake one locally. */
export interface ClaudeSettings {
  /** Such as `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/anthropic`. */
  readonly url: string
  /** The gateway's token; the gateway adds the Anthropic key it stores itself. */
  readonly gatewayToken: string
}

/** A client that sends no Anthropic key of its own, so the gateway's stored one is the only one used; tests pass the fake's `fetch`. */
export const claudeClient = (
  { url, gatewayToken }: ClaudeSettings,
  fetch?: typeof globalThis.fetch
) =>
  new Anthropic({
    fetch,
    apiKey: null,
    authToken: null,
    baseURL: url,
    defaultHeaders: {
      'cf-aig-authorization': `Bearer ${gatewayToken}`,
      authorization: null,
    },
  })

/**
 * Answers one message from the signed-in Athlete, as `asAthlete` binds them,
 * streaming the answer through `emit`, as askCoach in app/ask-coach.ts
 * describes. Every database read and write, the tools' included, is a short
 * transaction of its own through `asAthlete`, so none waits on the model.
 */
export const askCoach = (
  asAthlete: AsAthlete,
  services: Pick<CoachPorts, 'claude' | 'nearCap' | 'rejected' | 'failed'>,
  message: AskCoach,
  emit: Emit
): Promise<CoachEnding> =>
  ask(
    {
      ...services,
      turns: postgresCoachTurns(asAthlete),
      tools: (drafted) => coachTools(asAthlete, drafted),
      today: () => asAthlete(todayOf),
      now: () => new Date(),
    },
    message,
    emit
  )

/** Deletes every turn of an Athlete whose account is erased, with what each Conversation said and the tools it called. */
export const coachingEraser = eraserOf(turns)
