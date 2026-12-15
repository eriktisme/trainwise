import { type Href, useLocalSearchParams } from 'expo-router'

/** The link back on a Provider's screen: to Connections when opened from there, else Home. */
export const useProviderBackLink = (): { back: string; backTo: Href } => {
  const { from } = useLocalSearchParams<{ from?: string }>()
  return from === 'Connections'
    ? { back: 'Connections', backTo: '/connections' }
    : { back: 'Home', backTo: '/' }
}
