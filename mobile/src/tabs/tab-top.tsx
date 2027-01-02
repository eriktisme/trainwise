import { router } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'
import Animated, { useSharedValue } from 'react-native-reanimated'

import { AccountAvatar } from '@/account/account-avatar'
import { useDatabase } from '@/db/context'
import { formatTime } from '@/format/format'
import { ProblemLine, SavingLine } from '@/update/last-updated-line'
import { usePulledAt, useUpdating } from '@/update/running'
import { Icon } from '@/ui/icon'
import { Mark } from '@/ui/mark'
import { useReduceMotion } from '@/ui/motion'
import { Text } from '@/ui/text'
import { TopBar, useBarOffset, useTitleBottom } from '@/ui/top-bar'
import { useWaitingCount } from '@/waiting/waiting'

import { placePlus, seeTellHint } from './tell-hint'

const MARK_SIZE = 28
// Long enough to read "Updated at 12:02" once, then out of the way.
const JUST_UPDATED_MS = 2500

/**
 * The mark at the start of every tab's bar, which pulses while an Update runs
 * and lights up as the screen is pulled down. A tap opens Home, or on Home,
 * which passes `toTop`, scrolls back to the top.
 */
export function TabMark({ toTop }: { readonly toTop?: () => void }) {
  const updating = useUpdating()
  return (
    <Pressable
      testID="tab-mark"
      accessibilityRole="button"
      accessibilityLabel={updating ? 'TrainWise, updating' : 'TrainWise'}
      accessibilityHint={
        toTop === undefined ? 'Opens Home' : 'Scrolls to the top'
      }
      // Grows the 28-point mark's touch to 44 points without moving the bar.
      hitSlop={8}
      onPress={toTop ?? (() => router.navigate('/'))}
      className="active:opacity-70"
    >
      {/* The button says what the mark is, so TalkBack does not stop on its image as well. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Mark size={MARK_SIZE} updating={updating} offset={useBarOffset()} />
      </View>
    </Pressable>
  )
}

/** The +, opening Tell TrainWise, the bell, opening Waiting for you with a count of what waits, and the avatar, opening Account. */
export function TabActions({ from }: { readonly from: string }) {
  const db = useDatabase()
  const count = useWaitingCount()
  return (
    <View className="flex-row items-center gap-1">
      <Pressable
        testID="open-tell"
        accessibilityRole="button"
        accessibilityLabel="Tell TrainWise"
        accessibilityHint="Says something changed, such as pain or time off"
        onLayout={({ currentTarget }) => {
          // Only an old renderer hands a number, which cannot be measured.
          if (typeof currentTarget !== 'number')
            currentTarget.measureInWindow((x, _y, width) =>
              placePlus(x + width / 2)
            )
        }}
        onPress={() => {
          seeTellHint(db)
          router.push(`/tell?from=${encodeURIComponent(from)}`)
        }}
        className="size-11 items-center justify-center active:opacity-70"
      >
        <Icon
          name="plus"
          size={24}
          most={1.2}
          colorClassName="accent-foreground"
        />
      </Pressable>
      <Pressable
        testID="waiting-bell"
        accessibilityRole="button"
        accessibilityLabel={
          count === 0
            ? 'Waiting for you, nothing waits'
            : `Waiting for you, ${count} ${count === 1 ? 'thing' : 'things'}`
        }
        onPress={() => router.push(`/waiting?from=${encodeURIComponent(from)}`)}
        className="size-11 items-center justify-center active:opacity-70"
      >
        <Icon
          name="bell"
          size={22}
          most={1.2}
          colorClassName="accent-foreground"
        />
        {count === 0 ? null : (
          <View className="absolute top-1.5 right-0.5 h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-background bg-accent px-1">
            <NativeText
              maxFontSizeMultiplier={1}
              className="font-sans text-[10px] font-bold text-accent-foreground"
            >
              {count > 9 ? '9+' : count}
            </NativeText>
          </View>
        )}
      </Pressable>
      <Pressable
        testID="account"
        accessibilityRole="button"
        accessibilityLabel="Account"
        accessibilityHint="Opens your profile, Connections and signing out"
        onPress={() => router.push('/account')}
        className="rounded-full active:opacity-70"
      >
        <AccountAvatar />
      </Pressable>
    </View>
  )
}

/** The whole bar, for a tab whose content does not scroll under it the way `Screen`'s does, such as the Coach's. */
export function TabBar({
  title,
  from,
}: {
  readonly title: string
  readonly from: string
}) {
  const offset = useSharedValue(0)
  const { titleBottom } = useTitleBottom()
  return (
    <TopBar
      title={title}
      offset={offset}
      titleBottom={titleBottom}
      back={<TabMark />}
      action={<TabActions from={from} />}
      below={<TabStatus />}
    />
  )
}

/**
 * What the bar says under its row: nothing while all is current, a line
 * when it is not, "Updating…" in words when Reduce Motion keeps the mark
 * still, changes still saving in a pill over the content, and when a pull
 * to refresh is done, the time, briefly.
 */
export function TabStatus({ onHome = false }: { readonly onHome?: boolean }) {
  const updating = useUpdating()
  const still = useReduceMotion()
  const pulledAt = usePulledAt()
  return (
    <View className="px-4">
      {updating && still ? (
        <Text variant="caption" className="pb-2">
          Updating…
        </Text>
      ) : (
        <ProblemLine className="pb-2" onHome={onHome} />
      )}
      {/* Outside the swap, so a change long saving keeps its wait while "Updating…" stands in. */}
      <SavingLine className="top-full pt-2" />
      {pulledAt === undefined ? null : (
        <JustUpdated key={pulledAt.getTime()} at={pulledAt} />
      )}
    </View>
  )
}

// Fades in under the bar and out again by itself; a fade only, so it shows under Reduce Motion too.
function JustUpdated({ at }: { readonly at: Date }) {
  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-x-0 top-full items-end px-4 pt-2"
      style={{
        opacity: 0,
        animationName: {
          '0%': { opacity: 0 },
          '10%': { opacity: 1 },
          '80%': { opacity: 1 },
          '100%': { opacity: 0 },
        },
        animationDuration: JUST_UPDATED_MS,
        animationFillMode: 'forwards',
      }}
    >
      <View className="rounded-full border border-border bg-surface px-3 py-1.5">
        <Text
          testID="just-updated"
          variant="caption"
          maxFontSizeMultiplier={1.3}
        >
          {`Updated at ${formatTime(at)}`}
        </Text>
      </View>
    </Animated.View>
  )
}
