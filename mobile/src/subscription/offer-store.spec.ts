import { expect, it } from 'vitest'

import { offerStore } from './offer-store'

const answering = () => {
  const answers: ((offer: string) => void)[] = []
  const store = offerStore(
    () => new Promise<string>((resolve) => answers.push(resolve))
  )
  const answer = async (load: number, offer: string) => {
    answers[load]?.(offer)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { store, answer }
}

it.each([
  ['before', [0, 1]],
  ['after', [1, 0]],
] as const)(
  'shows only what was asked since the paywall opened, when the answer from before it closed comes %s',
  async (_, order) => {
    const { store, answer } = answering()
    store.subscribe(() => undefined)()
    store.subscribe(() => undefined)
    for (const load of order) {
      await answer(load, load === 0 ? 'closed' : 'open')
      expect(store.read()).not.toBe('closed')
    }
    expect(store.read()).toBe('open')
  }
)

it('keeps nothing that arrives while the paywall is closed', async () => {
  const { store, answer } = answering()
  store.subscribe(() => undefined)()
  await answer(0, 'closed')
  expect(store.read()).toBe('loading')
})
