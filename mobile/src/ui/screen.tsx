import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, Text as NativeText, View } from 'react-native'

import { Icon } from './icon'
import { Text } from './text'

interface ScreenProps {
  readonly title: string
  /** A line above the title, such as the date. */
  readonly eyebrow?: string
  /** The name of the screen this one returns to, shown as a link back to it. */
  readonly back?: string
  readonly children: ReactNode
}

/**
 * A scrolling screen below the status bar, with its title and, on a screen
 * opened from another, a link back. It leaves the bottom edge to the tab
 * bar, which keeps clear of the home indicator.
 */
export function Screen({ title, eyebrow, back, children }: ScreenProps) {
  const router = useRouter()
  return (
    <View className="flex-1 bg-background pt-safe">
      <ScrollView
        contentContainerClassName={`gap-4 px-4 pb-8 ${back === undefined ? 'pt-5' : 'pt-2'}`}
      >
        {back === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Back to ${back}`}
            onPress={() => router.back()}
            className="min-h-11 flex-row items-center gap-1 self-start active:opacity-70"
          >
            <Icon
              name="back"
              className="size-4.5"
              colorClassName="accent-accent"
            />
            <NativeText className="font-sans text-base text-accent">
              {back}
            </NativeText>
          </Pressable>
        )}
        <View className="gap-0.5">
          {eyebrow === undefined ? null : (
            <Text variant="caption">{eyebrow}</Text>
          )}
          <Text variant="title">{title}</Text>
        </View>
        {children}
      </ScrollView>
    </View>
  )
}
