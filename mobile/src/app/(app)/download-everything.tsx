import { Redirect } from 'expo-router'

/** Keeps a link to trainwise://download-everything working, now that Export your data offers it. */
export default function DownloadEverythingScreen() {
  return <Redirect href="/export" />
}
