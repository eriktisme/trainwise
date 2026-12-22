import type { ConsoleBackend } from '@repo/contracts'
import { env } from 'cloudflare:workers'

/** The console API in the backend, which reads one Athlete at a time as trainwise_console. */
export const backend = (): ConsoleBackend =>
  (env as unknown as { readonly BACKEND: ConsoleBackend }).BACKEND
