import { requireOptionalNativeModule } from 'expo'
import type { Calendar } from 'expo-localization'

// Optional rather than imported, so a development build made before expo-localization still starts.
const localization = requireOptionalNativeModule<{
  getCalendars: () => Calendar[]
}>('ExpoLocalization')

/**
 * The phone's IANA time zone, read from the system on every call, so it
 * follows a trip without a restart, where Hermes's Intl may keep the zone
 * it read at launch.
 */
export const phoneTimeZone = (): string => {
  try {
    const zone = localization?.getCalendars()[0]?.timeZone
    if (zone) return zone
  } catch {
    // Read as Intl has it below.
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}
