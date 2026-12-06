import { useAuth } from '@clerk/expo'
import Constants from 'expo-constants'
import { useCallback } from 'react'

const API_URL: unknown = Constants.expoConfig?.extra?.apiUrl

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false
      readonly reason: 'not configured' | 'offline' | 'signed out' | 'failed'
    }

/*
 * Calls the API as the signed-in person, with their current Clerk session
 * token. Expected outcomes, such as having no signal, come back as a result
 * rather than an exception, so a screen decides what each one shows.
 */
export const useApi = () => {
  const { getToken } = useAuth()

  return useCallback(
    async <T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> => {
      if (typeof API_URL !== 'string')
        return { ok: false, reason: 'not configured' }
      const token = await getToken()
      if (token === null) return { ok: false, reason: 'signed out' }
      const headers = new Headers(init.headers)
      headers.set('Authorization', `Bearer ${token}`)
      let response: Response
      try {
        response = await fetch(`${API_URL}${path}`, { ...init, headers })
      } catch {
        return { ok: false, reason: 'offline' }
      }
      if (response.status === 401) return { ok: false, reason: 'signed out' }
      if (!response.ok) return { ok: false, reason: 'failed' }
      return { ok: true, data: (await response.json()) as T }
    },
    [getToken]
  )
}
