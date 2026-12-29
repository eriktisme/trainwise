import { type Href, useRoute, useRouter, useScrollToTop } from 'expo-router'
import { useNavigationState } from 'expo-router/react-navigation'
import type { ReactNode } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text as NativeText,
  View,
} from 'react-native'

import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'

import { AboveKeyboardScope, useAboveKeyboard } from './above-keyboard'
import { earlierScreens, rememberTitle } from './back-history'
import { Icon } from './icon'
import { RowMenu } from './row-menu'
import { Text } from './text'
import { TopBar, useTitleBottom } from './top-bar'

interface ScreenProps {
  readonly title: string
  /** A shorter title for the bar once this one scrolls under it, when it does not fit there. */
  readonly barTitle?: string
  /** A line above the title, such as the date. */
  readonly eyebrow?: string
  /** The name of the screen this one returns to, shown as a link back to it. */
  readonly back?: string
  /** Where the link back always goes, as a tab a link may have opened this over; without it, the screen before, or Home when opened cold. */
  readonly backTo?: Href
  readonly children: ReactNode
  /** Lets a pull down fetch what is new, as on Home; `refreshing` is true while it does. */
  readonly refresh?: {
    readonly onRefresh: () => void
    readonly refreshing: boolean
  }
  /** Actions held below the scrolling content, in reach of the thumb, such as Approve and Decline. */
  readonly footer?: ReactNode
  /** One action for the whole screen, such as sharing it, beside the link back. */
  readonly action?: ReactNode
  /** What leads the bar on a tab, the mark, which also shows a pull to refresh, so iOS's own spinner stays hidden. */
  readonly leading?: ReactNode
  /** What the bar holds under its row, such as being offline. */
  readonly below?: ReactNode
}

/**
 * A scrolling screen below the status bar, with its title and, on a screen
 * opened from another, a link back. It leaves the bottom edge to the tab
 * bar, which keeps clear of the home indicator.
 */
export function Screen({
  title,
  barTitle = title,
  eyebrow,
  back,
  backTo,
  children,
  refresh,
  footer,
  action,
  leading,
  below,
}: ScreenProps) {
  const router = useRouter()
  const route = useRoute()
  // A tab's title is its tab's name, which the tab bar notes.
  if (leading === undefined) rememberTitle(route.key, title)
  const earlier = useNavigationState((state) =>
    earlierScreens(state.routes, state.index)
  )
  const { groups, onScroll, scrollRef } = useAboveKeyboard()
  const scrolled = useAnimatedRef<ScrollView>()
  // A tap on the tab already open takes its screen back to the top, as iOS apps do.
  useScrollToTop(scrolled)
  const offset = useScrollOffset(scrolled)
  const bar = useTitleBottom()
  return (
    <View className="flex-1 bg-background pt-safe">
      {/* Below the status bar, so a bar lying over the content starts there. */}
      <View className="flex-1">
        <TopBar
          title={barTitle}
          offset={offset}
          titleBottom={bar.titleBottom}
          below={below}
          back={
            leading ??
            (back === undefined ? undefined : (
              <RowMenu
                title="Go back to"
                // A long press lists every screen below, as iOS's own back button does.
                actions={earlier.map(({ title: name, steps }) => ({
                  label: name,
                  onPress: () => router.dismiss(steps),
                }))}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Back to ${back}`}
                  onPress={() =>
                    backTo !== undefined
                      ? router.dismissTo(backTo)
                      : router.canGoBack()
                        ? router.back()
                        : router.replace('/')
                  }
                  className="min-h-11 shrink flex-row items-center gap-1 active:opacity-70"
                >
                  <Icon
                    name="back"
                    size={18}
                    most={1.5}
                    colorClassName="accent-accent"
                  />
                  <NativeText
                    // As iOS keeps a back button near its size at every text size, so a long name stays on one line beside its chevron.
                    maxFontSizeMultiplier={1.5}
                    numberOfLines={1}
                    className="shrink font-sans text-base text-accent"
                  >
                    {back}
                  </NativeText>
                </Pressable>
              </RowMenu>
            ))
          }
          action={action}
        />
        <ScrollView
          ref={(node) => {
            scrolled(node)
            return scrollRef(node)
          }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          // A tap on a button under a field acts at once, a drag puts the keyboard away, and a covered field scrolls into view.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          refreshControl={
            refresh === undefined ? undefined : (
              <RefreshControl
                {...refresh}
                tintColor={leading === undefined ? undefined : 'transparent'}
              />
            )
          }
          contentContainerClassName={`gap-4 px-4 pb-8 ${leading !== undefined ? 'pt-2' : back === undefined && action === undefined ? 'pt-5' : 'pt-6'}`}
        >
          <View className="gap-0.5" onLayout={bar.onTitleLayout}>
            {eyebrow === undefined ? null : (
              <Text variant="caption">{eyebrow}</Text>
            )}
            <Text variant="title">{title}</Text>
          </View>
          <AboveKeyboardScope value={groups}>{children}</AboveKeyboardScope>
        </ScrollView>
      </View>
      {footer === undefined ? null : (
        <View className="gap-2 border-t border-sheet-border bg-sheet px-4 pt-3 pb-safe-or-3">
          {footer}
        </View>
      )}
    </View>
  )
}
