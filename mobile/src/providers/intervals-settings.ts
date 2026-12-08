import * as WebBrowser from 'expo-web-browser'

// Where an Athlete changes their Thresholds and Zones; Intervals.icu asks them to sign in if they are not.
const SETTINGS_URL = 'https://intervals.icu/settings'

/** Opens Intervals.icu's settings, where each Sport's Thresholds and Zones are set. */
export const openIntervalsSettings = async (): Promise<void> => {
  await WebBrowser.openBrowserAsync(SETTINGS_URL)
}

/** Exactly what TrainWise reads from Intervals.icu and writes there, said once wherever the Connection is. */
export const INTERVALS_ACCESS =
  'TrainWise reads your activities, thresholds and zones, and writes only your planned runs, rides and goal events to your Intervals.icu calendar.'
