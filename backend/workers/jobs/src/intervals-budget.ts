import { DurableObject } from 'cloudflare:workers'

import {
  type BudgetState,
  EMPTY_BUDGET,
  pauseBudget,
  reserveRequest,
  reserveRequestWithin,
} from '@/domain/contexts/providers'

const STATE = 'budget'

/**
 * The one place every Import reserves its next request to Intervals.icu, so
 * the app-wide limits hold however many run at once. One instance, named
 * `intervals`, which handles one call at a time; its state is a few counts,
 * whatever the traffic.
 */
export class IntervalsBudget extends DurableObject<Env> {
  private read(): BudgetState {
    return this.ctx.storage.kv.get<BudgetState>(STATE) ?? EMPTY_BUDGET
  }

  reserve(longestWaitMs?: number): number {
    const now = Date.now()
    const { at, state } =
      longestWaitMs === undefined
        ? reserveRequest(this.read(), now)
        : reserveRequestWithin(this.read(), now, longestWaitMs)
    this.ctx.storage.kv.put(STATE, state)
    return at
  }

  pauseUntil(at: number): void {
    this.ctx.storage.kv.put(STATE, pauseBudget(this.read(), at))
  }
}
