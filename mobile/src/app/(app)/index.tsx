import { UserButton } from '@clerk/expo/native-components'
import { useEffect, useState } from 'react'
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
  const [connection, setConnection] = useState<string>()

  // Proves the round trip: the phone's Clerk session, accepted by the API.
  useEffect(() => {
    void api<{ userId: string }>('/v1/me').then((result) =>
      setConnection(result.ok ? 'Connected' : CONNECTION[result.reason])
    )
  }, [api])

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
