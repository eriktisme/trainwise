import { describe, expect, it } from 'vitest'
import { hideBests } from './hide-bests'
import type { BestsHiding } from './ports'

describe('hiding Best Efforts', () => {
  it('leaves an effort hidden on its own still hidden once the whole Activity is shown again', async () => {
    let held: BestsHiding = { bestsHidden: false, hiddenEfforts: [] }
    const bests = {
      of: async () => held,
      keep: async (_: string, hiding: BestsHiding) => {
        held = hiding
      },
    }
    const activityId = '0193a1b2-0000-7000-8000-000000000001'

    await hideBests(bests, { activityId, hidden: true, measure: 5000 })
    await hideBests(bests, { activityId, hidden: true })
    await hideBests(bests, { activityId, hidden: false })

    expect(held).toEqual({ bestsHidden: false, hiddenEfforts: [5000] })
  })
})
