import { Pressable, View } from 'react-native'

import { useDatabase } from '@/db/context'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { dismissInsight, openInsight, useWins } from './insights'
import type { InsightView } from './view'

/** The newest Win at the top of Home and the Coach tab, as good news apart from the warnings; left out when there is none. */
export function WinBanner() {
  const db = useDatabase()
  return (
    <WinCard
      wins={useWins()}
      onOpen={openInsight}
      onDismiss={(id) => dismissInsight(db, id)}
    />
  )
}

/** The banner itself, for the Wins given, newest first. */
export function WinCard({
  wins,
  onOpen,
  onDismiss,
}: {
  readonly wins: readonly InsightView[]
  readonly onOpen: (id: string) => void
  readonly onDismiss: (id: string) => void
}) {
  const [win] = wins
  if (win === undefined) return null
  const [number] = win.stats
  const more = wins.length - 1
  return (
    <View
      testID="win-banner"
      className="flex-row items-start gap-2 rounded-2xl bg-positive-soft py-3 pl-4"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Good news: ${win.title}`}
        accessibilityHint="Opens what moved and its numbers"
        onPress={() => onOpen(win.id)}
        className="min-h-11 flex-1 gap-2 active:opacity-70"
      >
        <View className="flex-row items-start gap-2">
          <Icon
            name="celebrate"
            size={20}
            line="label"
            colorClassName="accent-positive"
          />
          <Text variant="label" tone="positive">
            Good news
          </Text>
        </View>
        {number === undefined ? null : (
          <View className="gap-0.5">
            <Text variant="title" className="tabular-nums">
              {number.value}
            </Text>
            <Text variant="caption">{number.label}</Text>
          </View>
        )}
        <Text className="font-semibold">{win.title}</Text>
        {more === 0 ? null : (
          <Text variant="caption">
            {more === 1
              ? 'And 1 more, once you close this one'
              : `And ${more} more, once you close this one`}
          </Text>
        )}
      </Pressable>
      {/* Its own target, beside the card's, so closing never opens the sheet; raised to sit on the "Good news" line. */}
      <Pressable
        testID="win-dismiss"
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        accessibilityHint="Takes it off every phone of yours"
        onPress={() => onDismiss(win.id)}
        className="-mt-3 size-11 items-center justify-center active:opacity-70"
      >
        <Icon name="cross" size={18} colorClassName="accent-muted" />
      </Pressable>
    </View>
  )
}

/** One Win in a list, such as the Weekly Review's, in the banner's good-news look; it opens its sheet while the phone still holds it. */
export function WinRow({
  win,
  onOpen,
}: {
  readonly win: InsightView
  readonly onOpen: (() => void) | undefined
}) {
  const content = (
    <>
      <Icon
        name="celebrate"
        size={18}
        line="body"
        colorClassName="accent-positive"
      />
      <Text className="flex-1">{win.title}</Text>
      {onOpen === undefined ? null : (
        <Icon
          name="forward"
          size={18}
          line="body"
          colorClassName="accent-muted"
        />
      )}
    </>
  )
  const row =
    'min-h-11 flex-row items-start gap-2.5 rounded-2xl bg-positive-soft p-3'
  return onOpen === undefined ? (
    <View
      testID="win-row"
      accessible
      accessibilityLabel={`Good news: ${win.title}`}
      className={row}
    >
      {content}
    </View>
  ) : (
    <Pressable
      testID="win-row"
      accessibilityRole="button"
      accessibilityLabel={`Good news: ${win.title}`}
      accessibilityHint="Opens what moved and its numbers"
      onPress={onOpen}
      className={`${row} active:opacity-70`}
    >
      {content}
    </Pressable>
  )
}
