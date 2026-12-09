import { describe, expect, it } from 'vitest'

import { commandHandlersFor } from './commands'

describe('the Commands for the tests', () => {
  it.each(['noop', 'draftTestProposal'])(
    'has %s only in the local environment',
    (name) => {
      expect(commandHandlersFor('local')).toHaveProperty(name)
      for (const environment of ['production', 'preview', '', undefined])
        expect(commandHandlersFor(environment)).not.toHaveProperty(name)
    }
  )
})
