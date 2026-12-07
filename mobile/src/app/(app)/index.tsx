import { UserButton } from '@clerk/expo/native-components'
import { startTransition, useActionState, useEffect } from 'react'
import { Text, View } from 'react-native'

import { type ApiResult, useApi } from '@/api/client'

const CONNECTION: Record<
  Exclude<ApiResult<unknown>, { ok: true }>['reason'],
  string
> = {
  'not configured': 'No API set for this build',
  offline: 'Offline',
  'signed out': 'The API did not accept this session',
  failed: 'The API could not answer',
}

export default function Home() {
  const api = useApi()
  // Proves the round trip: the phone's Clerk session, accepted by the API.
  const [connection, checkConnection] = useActionState<string | undefined>(
    async () => {
      const result = await api<{ userId: string }>('/v1/me')
      return result.ok ? 'Connected' : CONNECTION[result.reason]
    },
    undefined
  )

  useEffect(() => {
    startTransition(checkConnection)
  }, [checkConnection])

  return (
    <View className="flex-1 bg-background pt-safe pb-safe">
      <View className="flex-row justify-end px-4 py-2">
        <View className="size-11">
          <UserButton />
        </View>
      </View>
      <View className="flex-1 items-center justify-center gap-2 px-8">
        <Text
          accessibilityRole="header"
          className="font-sans text-4xl font-bold text-foreground"
        >
          TrainWise
        </Text>
        <Text testID="connection" className="font-sans text-base text-muted">
          {connection ?? ' '}
        </Text>
      </View>
    </View>
  )
}
