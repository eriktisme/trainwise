import { DurableObject } from 'cloudflare:workers'

import {
  type BudgetState,
  EMPTY_BUDGET,
  pacedBy,
  pauseBudget,
  backgroundRoomAt,
  reserveBackgroundRequest,
  reserveRequest,
  reserveRequestWithin,
} from '@/domain/contexts/providers'

const STATE = 'budget'

/**
 * The one place every request to Intervals.icu from a job reserves its time,
 * so the app-wide limits hold however many run at once, and measuring takes
 * only what the work an Athlete waits on leaves. One instance, named
 * `intervals`, which handles one call at a time; its state is a few counts,
 * whatever the traffic.
 */
export class IntervalsBudget extends DurableObject<Env> {
  private read(): BudgetState {
    // Spread over the empty one, so a budget kept before the background lane existed reads as one with it idle.
    return { ...EMPTY_BUDGET, ...this.ctx.storage.kv.get<BudgetState>(STATE) }
  }

  // 1 deployed; only a spec against the fake Intervals.icu raises it.
  private paced() {
    return pacedBy(Number(this.env.INTERVALS_PACE_FACTOR))
  }

  reserve(longestWaitMs?: number): number {
    const now = Date.now()
    const { limits } = this.paced()
    const { at, state } =
      longestWaitMs === undefined
        ? reserveRequest(this.read(), now, limits)
        : reserveRequestWithin(this.read(), now, longestWaitMs, limits)
    this.ctx.storage.kv.put(STATE, state)
    return at
  }

  /** For work nobody is waiting on, such as measuring, so it never holds an Import, a Sync or a Delivery back. */
  reserveBackground(longestWaitMs?: number): number {
    const { limits, background } = this.paced()
    const { at, state } = reserveBackgroundRequest(
      this.read(),
      Date.now(),
      longestWaitMs,
      limits,
      background
    )
    this.ctx.storage.kv.put(STATE, state)
    return at
  }

  /** How long until the background lane's daily share has room for that many more requests. */
  backgroundRoomInMs(requests: number): number {
    const now = Date.now()
    return backgroundRoomAt(this.read(), now, requests) - now
  }

  pauseUntil(at: number): void {
    this.ctx.storage.kv.put(STATE, pauseBudget(this.read(), at))
  }
}
