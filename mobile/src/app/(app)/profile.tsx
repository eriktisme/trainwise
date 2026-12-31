import { router } from 'expo-router'
import { View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { formatDate, formatHeartRate } from '@/format/format'
import { useIntervals } from '@/providers/intervals'
import { openIntervalsSettings } from '@/providers/intervals-settings'
import {
  heartRateBandsOf,
  type SportValues,
  thresholdLinesOf,
  type ZoneBand,
  zoneBandsOf,
} from '@/thresholds/describe'
import { ThresholdProposals } from '@/thresholds/proposal-card'
import { readThresholds, THRESHOLD_TABLES } from '@/thresholds/read'
import { Card } from '@/ui/card'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { sportLabel } from '@/ui/sport'
import { Stat, StatGrid } from '@/ui/stat'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { ZoneRow } from '@/ui/zone-row'

const ZONES_OF = { running: 'Pace zones', cycling: 'Power zones' } as const

const openSettings = () => void openIntervalsSettings()

const HINT = 'Opens Intervals.icu, where you can change it'

/**
 * The Athlete Profile: the Thresholds and Zones Intervals.icu holds for
 * running and cycling, from the phone's database, so it opens with no signal.
 */
export default function ProfileScreen() {
  const thresholds = useLiveQuery(readThresholds, THRESHOLD_TABLES)
  // A Synthetic Athlete has no Intervals.icu to change them in.
  const editable = useIntervals().state.status === 'connected'

  return (
    <View testID="profile" className="flex-1 bg-background">
      <Screen title="Your profile" back="Home">
        {thresholds === undefined ? (
          <EmptyState
            title="No thresholds yet"
            message="Your thresholds and zones appear here once TrainWise has brought them in from Intervals.icu."
            action={
              editable
                ? undefined
                : {
                    label: 'Connect Intervals.icu',
                    onPress: () => router.replace('/intervals'),
                  }
            }
          />
        ) : (
          <>
            <Text variant="caption">
              From Intervals.icu, copied {formatDate(thresholds.mirroredAt)}.
              {editable ? ' Tap one to change it there.' : ''}
            </Text>
            <ThresholdProposals from="Your profile" />
            {thresholds.sports.map((sport) => (
              <SportSection
                key={sport.sport}
                sport={sport}
                editable={editable}
              />
            ))}
            {thresholds.restingHeartRate === null ? null : (
              <View className="gap-3">
                <Text variant="heading">Heart rate</Text>
                <ListRow
                  testID="threshold-resting-heart-rate"
                  title="Resting heart rate"
                  value={formatHeartRate(thresholds.restingHeartRate)}
                  strong
                  hint={editable ? HINT : undefined}
                  onPress={editable ? openSettings : undefined}
                  ends="elsewhere"
                  last
                />
              </View>
            )}
          </>
        )}
      </Screen>
    </View>
  )
}

function SportSection({
  sport,
  editable,
}: {
  readonly sport: SportValues
  readonly editable: boolean
}) {
  const lines = thresholdLinesOf(sport)
  const bands = zoneBandsOf(sport)
  const heartRateBands = heartRateBandsOf(sport)
  return (
    <View testID={`profile-${sport.sport}`} className="gap-3 pt-2">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text variant="heading">{sportLabel[sport.sport]}</Text>
        {sport.setAt === null ? null : (
          <Text variant="caption">
            Updated in Intervals.icu on {formatDate(sport.setAt)}
          </Text>
        )}
      </View>
      {lines.length === 0 ? (
        <Text variant="caption">
          Intervals.icu has no thresholds for {sportLabel[sport.sport]} yet.
        </Text>
      ) : (
        <StatGrid columns={lines.length}>
          {lines.map((line) => (
            <Stat
              key={line.key}
              label={line.label}
              value={line.value}
              hint={editable ? HINT : undefined}
              onPress={editable ? openSettings : undefined}
            />
          ))}
        </StatGrid>
      )}
      {editable &&
      sport.sport === 'cycling' &&
      sport.thresholdPower === null &&
      sport.thresholdHeartRate === null ? (
        <Text testID="set-ride-heart-rate" variant="caption">
          Riding with a power meter? Set your threshold heart rate in
          Intervals.icu, and TrainWise can offer a test that finds your
          threshold power.
        </Text>
      ) : null}
      <ZoneCard title={ZONES_OF[sport.sport]} bands={bands} />
      <ZoneCard title="Heart rate zones" bands={heartRateBands} />
    </View>
  )
}

function ZoneCard({
  title,
  bands,
}: {
  readonly title: string
  readonly bands: readonly ZoneBand[]
}) {
  if (bands.length === 0) return null
  return (
    <Card>
      <Text className="font-semibold">{title}</Text>
      <View accessibilityRole="list" accessibilityLabel={title}>
        {bands.map((band, index) => (
          <ZoneRow
            key={band.shade}
            band={band}
            last={index === bands.length - 1}
          />
        ))}
      </View>
    </Card>
  )
}
