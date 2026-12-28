/** What `dev-env info --json` reports, as far as the app needs it. */
export interface DevEnvInfo {
  readonly environments: readonly {
    readonly target: string
    readonly mode: string
    readonly services: Readonly<
      Record<string, { readonly url?: string; readonly lanUrl?: string }>
    >
  }[]
}

const addressOf = (info: DevEnvInfo, service: string): string | undefined => {
  const found = info.environments.find(
    ({ target, mode }) => target === 'backend' && mode === 'dev'
  )?.services[service]
  return found?.lanUrl ?? found?.url
}

/**
 * This checkout's local API: its network address when the backend was started
 * with `--lan`, so a phone on the same Wi-Fi reaches it, and its loopback
 * address otherwise, which only the Mac and its simulator reach.
 */
export const localApiUrl = (info: DevEnvInfo): string | undefined =>
  addressOf(info, 'api')

/** This checkout's fake RevenueCat, found the same way. */
export const localRevenueCatUrl = (info: DevEnvInfo): string | undefined =>
  addressOf(info, 'revenuecat')
