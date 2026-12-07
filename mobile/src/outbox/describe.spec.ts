import { describe, expect, it } from 'vitest'

import { describeStuck, describeWaiting } from './describe'

describe('a stuck change', () => {
  it('names the changes behind it only when there are some', () => {
    expect([0, 1, 2].map(describeStuck)).toEqual([
      'TrainWise has not taken this change after several tries.',
      'TrainWise has not taken this change after several tries, and 1 change after it is waiting too.',
      'TrainWise has not taken this change after several tries, and 2 changes after it are waiting too.',
    ])
  })
})

describe('the changes waiting to send', () => {
  it('say nothing when there are none', () => {
    expect([0, 1, 2].map(describeWaiting)).toEqual([
      undefined,
      '1 change waiting to send',
      '2 changes waiting to send',
    ])
  })
})
