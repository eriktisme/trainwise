import { router } from 'expo-router'
import { View } from 'react-native'

import { useAppleHealth } from '@/apple-health/apple-health'
import { useHevy } from '@/providers/hevy'
import { useIntervals } from '@/providers/intervals'
import { connectionLabel } from '@/providers/connections'
import { whyNotChecked } from '@/providers/why-not'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { CannotReachNotice } from '@/update/last-updated-line'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

/** Every Provider TrainWise reads from or sends to, and whether each is connected. */
export default function ConnectionsScreen() {
  const intervals = useIntervals().state
  const hevy = useHevy().state
  const health = useAppleHealth().state
  const why =
    (intervals.status === 'unknown' ? intervals.why : undefined) ??
    (hevy.status === 'unknown' ? hevy.why : undefined)

  return (
    <View testID="connections" className="flex-1 bg-background">
      <Screen title="Connections" back="Home">
        <Text variant="caption">
          Where TrainWise reads your training from, and where it sends your
          workouts.
        </Text>
        {why === undefined ? (
          <CannotReachNotice />
        ) : (
          <View testID="connections-not-checked">
            <ErrorState {...whyNotChecked(why, 'your apps are')} />
          </View>
        )}
        <View>
          <ListRow
            testID="open-intervals"
            title="Intervals.icu"
            detail="Activities and planned workouts"
            value={connectionLabel(intervals)}
            onPress={() =>
              router.push({
                pathname: '/intervals',
                params: { from: 'Connections' },
              })
            }
          />
          <ListRow
            testID="open-hevy"
            title="Hevy"
            detail="Strength sessions"
            value={connectionLabel(hevy)}
            onPress={() =>
              router.push({
                pathname: '/hevy',
                params: { from: 'Connections' },
              })
            }
            last={health.status === 'unavailable'}
          />
          {health.status === 'unavailable' ? null : (
            <ListRow
              testID="open-apple-health"
              title="Apple Health"
              detail="Sleep, resting heart rate and HRV"
              value={
                health.status === 'on'
                  ? 'On'
                  : health.status === 'off'
                    ? 'Off'
                    : undefined
              }
              onPress={() =>
                router.push({
                  pathname: '/apple-health',
                  params: { from: 'Connections' },
                })
              }
              last
            />
          )}
        </View>
      </Screen>
    </View>
  )
}
