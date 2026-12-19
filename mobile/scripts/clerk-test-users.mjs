// The test Users the Maestro flows sign up in Clerk's development instance, which holds at most 100 Users.
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const CLERK_API = 'https://api.clerk.com/v1'
// The address every other flow shares, which must stay.
const SHARED_ADDRESS = 'maestro+clerk_test@trainwise.dev'

/**
 * The development instance's secret key from backend/.env, loaded as the backend's own dev-env.ts loads it.
 * Returns the reason instead when there is none, or when it is not a development key, which starts sk_test_; production's starts sk_live_.
 */
export const developmentKey = () => {
  const envFile = join(import.meta.dirname, '../../backend/.env')
  if (!existsSync(envFile))
    return { refused: 'there is no backend/.env in this checkout' }
  process.loadEnvFile(envFile)
  const key = process.env.CLERK_SECRET_KEY ?? ''
  if (key === '') return { refused: 'backend/.env has no CLERK_SECRET_KEY' }
  if (!key.startsWith('sk_test_'))
    return {
      refused:
        "backend/.env's CLERK_SECRET_KEY is not a development instance's key, which starts sk_test_",
    }
  return { key }
}

const clerk = async (key, path, init = {}) => {
  for (;;) {
    const response = await fetch(`${CLERK_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${key}` },
    })
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After') ?? 1)
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
      continue
    }
    if (!response.ok)
      throw new Error(
        `Clerk answered ${response.status} to ${init.method ?? 'GET'} ${path}`
      )
    return response.json()
  }
}

const isFlowAddress = (address) =>
  address !== SHARED_ADDRESS &&
  address.startsWith('maestro-') &&
  address.includes('+clerk_test@')

/** Every User with a flow's own `maestro-` test address, never the shared one, with when Clerk made them. */
export const flowUsers = async (key) => {
  const users = []
  for (let offset = 0; ; offset += 500) {
    const page = await clerk(
      key,
      `/users?email_address_query=${encodeURIComponent('+clerk_test')}&limit=500&offset=${offset}`
    )
    users.push(...page)
    if (page.length < 500) break
  }
  return users
    .map((user) => ({
      id: user.id,
      createdAt: user.created_at,
      address: user.email_addresses
        .map((email) => email.email_address)
        .find(isFlowAddress),
    }))
    .filter((user) => user.address !== undefined)
}

export const deleteUser = (key, user) =>
  clerk(key, `/users/${user.id}`, { method: 'DELETE' })
