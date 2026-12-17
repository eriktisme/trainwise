import type { Flag } from '@repo/contracts'
import Storage from 'expo-sqlite/kv-store'
import { useSyncExternalStore } from 'react'

import { posthog } from '@/product-events/posthog'

import { flagReader } from './flags'

/** The app's flags, as PostHog last answered; every flag is off without a PostHog key. */
export const flags = flagReader(Storage)

posthog?.onFeatureFlags((answer) => flags.remember(answer))

/** Whether a flagged feature shows; read in one place for each feature, and kept current as PostHog answers. */
export const useFlag = (flag: Flag): boolean =>
  useSyncExternalStore(flags.subscribe, () => flags.isOn(flag))
