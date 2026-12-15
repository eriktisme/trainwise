import { Text as NativeText, View } from 'react-native'

import type { WeekMinutes } from './phase-detail'

export interface WeekBar {
  readonly key: string
  /** Under the bar, such as "W3". */
  readonly label: string
  readonly minutes: WeekMinutes
  /** The current plan's minutes, drawn as an outline behind a Draft's bar. */
  readonly was?: WeekMinutes
  /** The Week today is in, or a Week a Draft changes; a past Week fades. */
  readonly mark: 'now' | 'changed' | 'past' | 'plain'
}

const HEIGHT = 88

const total = ({ run, ride, other }: WeekMinutes) => run + ride + other

/**
 * The hours of each Week of a Phase side by side, run and ride stacked, so a
 * glance shows how the load builds and where it eases.
 */
export function WeekBars({
  bars,
  label,
}: {
  readonly bars: readonly WeekBar[]
  /** What the chart says, read aloud in place of the bars. */
  readonly label: string
}) {
  const most = Math.max(
    1,
    ...bars.map((bar) =>
      Math.max(total(bar.minutes), bar.was === undefined ? 0 : total(bar.was))
    )
  )
  const height = (minutes: number) => (HEIGHT * minutes) / most
  return (
    <View
      testID="week-bars"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="gap-1.5"
    >
      <View className="flex-row items-end gap-1.5" style={{ height: HEIGHT }}>
        {bars.map((bar) => (
          <View
            key={bar.key}
            className="flex-1 justify-end"
            style={{ height: HEIGHT }}
          >
            {bar.was === undefined ? null : (
              <View
                className="absolute inset-x-0 bottom-0 rounded-sm border border-dashed border-muted"
                style={{ height: height(total(bar.was)) }}
              />
            )}
            <View
              className={`overflow-hidden rounded-sm ${bar.was === undefined ? '' : 'mx-1'} ${bar.mark === 'past' ? 'opacity-40' : ''} ${bar.mark === 'now' ? 'border-2 border-accent' : ''}`}
            >
              {bar.mark === 'changed' || bar.was !== undefined ? (
                <View
                  className={bar.mark === 'changed' ? 'bg-accent' : 'bg-band'}
                  style={{ height: height(total(bar.minutes)) }}
                />
              ) : (
                <>
                  <View
                    className="bg-muted"
                    style={{ height: height(bar.minutes.other) }}
                  />
                  <View
                    className="bg-ride"
                    style={{ height: height(bar.minutes.ride) }}
                  />
                  <View
                    className="bg-run"
                    style={{ height: height(bar.minutes.run) }}
                  />
                </>
              )}
            </View>
          </View>
        ))}
      </View>
      <View className="flex-row gap-1.5">
        {bars.map((bar) => (
          <NativeText
            key={bar.key}
            // The chart is read aloud whole, and its labels must stay under their bars at every text size.
            maxFontSizeMultiplier={1.5}
            className={`flex-1 text-center font-sans text-xs ${bar.mark === 'now' || bar.mark === 'changed' ? 'font-semibold text-foreground' : 'text-muted'}`}
          >
            {bar.label}
          </NativeText>
        ))}
      </View>
    </View>
  )
}
