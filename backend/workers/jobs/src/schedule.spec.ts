import { describe, expect, it } from 'vitest'

import wrangler from '../wrangler.json' with { type: 'json' }
import { runOf } from './schedule'

describe('the schedule', () => {
  it('has a run for every Cron Trigger the Worker is given', () => {
    const missing = wrangler.triggers.crons.filter(
      (cron) => runOf(cron) === undefined
    )

    expect(missing).toEqual([])
  })
})
