import { DurableObject } from 'cloudflare:workers'

import { decideRequest, type Permit } from '@/domain/contexts/providers'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The one place every Import asks before it calls Intervals.icu, so the
 * app-wide limits hold however many run at once. One instance, named
 * `intervals`, which handles one call at a time.
 */
export class IntervalsBudget extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(
      'create table if not exists sent (at integer not null)'
    )
  }

  take(): Permit {
    const now = Date.now()
    const sql = this.ctx.storage.sql
    sql.exec('delete from sent where at <= ?', now - DAY_MS)
    const sentAt = sql
      .exec<{ at: number }>('select at from sent order by at')
      .toArray()
      .map((row) => row.at)
    const pausedUntil = this.ctx.storage.kv.get<number>('pausedUntil') ?? 0
    const permit = decideRequest(sentAt, pausedUntil, now)
    if (permit.granted) sql.exec('insert into sent (at) values (?)', now)
    return permit
  }

  pauseUntil(at: number): void {
    const current = this.ctx.storage.kv.get<number>('pausedUntil') ?? 0
    if (at > current) this.ctx.storage.kv.put('pausedUntil', at)
  }
}
