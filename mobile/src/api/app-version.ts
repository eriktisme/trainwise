import { APP_VERSION_HEADER } from '@repo/contracts'
import Constants from 'expo-constants'

/** The header that names this build, or none when the phone cannot say which it is. */
export const appVersionHeader = (): Readonly<Record<string, string>> => {
  const version = Constants.expoConfig?.version
  const build =
    Constants.platform?.ios?.buildNumber ??
    Constants.platform?.android?.versionCode
  return version === undefined || build == null
    ? {}
    : { [APP_VERSION_HEADER]: `${version}+${build}` }
}
