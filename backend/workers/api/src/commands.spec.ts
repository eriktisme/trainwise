import { describe, expect, it } from 'vitest'

import { commandHandlersFor } from './commands'

describe('the noop Command', () => {
  it('has a handler only in the local environment', () => {
    expect(commandHandlersFor('local')).toHaveProperty('noop')
    for (const environment of ['production', 'preview', '', undefined])
      expect(commandHandlersFor(environment)).not.toHaveProperty('noop')
  })
})
