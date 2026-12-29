import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { SearchResult } from './search-result'

vi.mock('../app/athletes/[id]/actions', () => ({}))
vi.mock('../app/tickets/[number]/actions', () => ({}))

const athlete = {
  id: '0198f2c4-7d1e-7a3b-8c5d-1234567890ab',
  signedUpAt: '2026-12-01T08:00:00Z',
}

const shown = (synthetic: boolean) =>
  renderToStaticMarkup(
    createElement(SearchResult, {
      answer: { outcome: 'found', athlete: { ...athlete, synthetic } },
      asked: new FormData(),
    })
  )

describe('a search result', () => {
  it('labels a Synthetic Athlete, and only one', () => {
    expect(shown(true)).toContain('Synthetic')
    expect(shown(false)).not.toContain('Synthetic')
  })
})
