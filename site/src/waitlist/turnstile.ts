/** The form field Turnstile's token is posted in, as Cloudflare names it. */
export const TURNSTILE_FIELD = 'cf-turnstile-response'

const SCRIPT =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

// Cloudflare's always-passing testing key, for a build without the deployed widget's.
const TESTING_SITE_KEY = '1x00000000000000000000AA'

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string
      appearance: 'interaction-only'
      size: 'flexible'
      theme: 'auto'
      'response-field': false
      callback: (token: string) => void
      'error-callback': () => boolean
      'expired-callback': () => void
      'before-interactive-callback': () => void
      'after-interactive-callback': () => void
    }
  ): string
  reset(widget: string): void
  remove(widget: string): void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | undefined

// Fetched only once someone reaches for a form, so the page loads without it.
const load = (): Promise<TurnstileApi> =>
  (loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () =>
      window.turnstile === undefined
        ? reject(new Error('Turnstile did not load.'))
        : resolve(window.turnstile)
    script.onerror = () => {
      loading = undefined
      script.remove()
      reject(new Error('Turnstile did not load.'))
    }
    document.head.append(script)
  }))

const WAIT_MS = 60_000

/**
 * One form's Turnstile widget, which stays out of sight unless Cloudflare
 * needs the visitor to act. Each token is good for one join.
 */
export const turnstileIn = (container: () => HTMLElement | null) => {
  let widget: string | undefined
  let token: string | undefined
  let waiting: ((token: string | undefined) => void)[] = []

  const settle = (value: string | undefined) => {
    for (const resolve of waiting) resolve(value)
    waiting = []
  }

  const prepare = async (): Promise<TurnstileApi | undefined> => {
    const element = container()
    if (element === null) return undefined
    const api = await load().catch(() => undefined)
    if (api === undefined) return api
    // A form shown again after "Use another email" has a new, empty container.
    if (widget !== undefined && element.hasChildNodes()) return api
    if (widget !== undefined) api.remove(widget)
    token = undefined
    widget = api.render(element, {
      sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY ?? TESTING_SITE_KEY,
      appearance: 'interaction-only',
      size: 'flexible',
      theme: 'auto',
      'response-field': false,
      callback: (next) => {
        token = next
        settle(next)
      },
      'error-callback': () => {
        token = undefined
        settle(undefined)
        return true
      },
      'expired-callback': () => {
        token = undefined
      },
      'before-interactive-callback': () => {
        element.dataset.shown = ''
      },
      'after-interactive-callback': () => {
        delete element.dataset.shown
      },
    })
    return api
  }

  return {
    prepare: () => void prepare(),
    /** A fresh token, or undefined when Turnstile failed or could not load. */
    token: async (): Promise<string | undefined> => {
      const api = await prepare()
      if (api === undefined) return undefined
      if (token !== undefined) return token
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(undefined), WAIT_MS)
        waiting.push((value) => {
          clearTimeout(timer)
          resolve(value)
        })
      })
    },
    /** Spends the token, so the next join gets a new one. */
    reset: () => {
      token = undefined
      if (widget !== undefined) window.turnstile?.reset(widget)
    },
  }
}
