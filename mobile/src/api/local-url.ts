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

/**
 * This checkout's local API: its network address when the backend was started
 * with `--lan`, so a phone on the same Wi-Fi reaches it, and its loopback
 * address otherwise, which only the Mac and its simulator reach.
 */
export const localApiUrl = (info: DevEnvInfo): string | undefined => {
  const api = info.environments.find(
    ({ target, mode }) => target === 'backend' && mode === 'dev'
  )?.services.api
  return api?.lanUrl ?? api?.url
}
