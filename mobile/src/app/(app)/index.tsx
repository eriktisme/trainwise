import { useAuth } from '@clerk/expo'
import { UserButton } from '@clerk/expo/native-components'
import { Suspense, use } from 'react'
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

// Proves the round trip: the phone's Clerk session, accepted by the API.
const checkConnection = async (
  api: ReturnType<typeof useApi>
): Promise<string> => {
  const result = await api<{ userId: string }>('/v1/me')
  return result.ok ? 'Connected' : CONNECTION[result.reason]
}

/*
 * use() needs the same promise on every render, so the check is kept here,
 * outside the screen, once per session. Home opens once per sign-in, so that
 * is once each time it opens.
 */
let checked:
  | { readonly sessionId: string; readonly connection: Promise<string> }
  | undefined

const connectionFor = (
  sessionId: string,
  api: ReturnType<typeof useApi>
): Promise<string> => {
  if (checked?.sessionId !== sessionId)
    checked = {
      sessionId,
      // use() hands a rejection to the error screen; a line reads better.
      connection: checkConnection(api).catch(() => CONNECTION.failed),
    }
  return checked.connection
}

function ConnectionLine({ connection }: { connection: Promise<string> }) {
  return (
    <Text testID="connection" className="font-sans text-base text-muted">
      {use(connection)}
    </Text>
  )
}

export default function Home() {
  const { sessionId } = useAuth()
  const api = useApi()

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
        <Suspense
          fallback={
            <Text className="font-sans text-base text-muted">
              Checking the connection
            </Text>
          }
        >
          <ConnectionLine connection={connectionFor(sessionId ?? '', api)} />
        </Suspense>
      </View>
    </View>
  )
}
