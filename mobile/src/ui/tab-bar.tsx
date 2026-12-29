import { Pressable, Text, View } from 'react-native'

import { Icon, type IconName } from './icon'

export type Tab = 'home' | 'plan' | 'activities' | 'coach' | 'progress'

const TABS: readonly {
  readonly tab: Tab
  readonly label: string
  readonly icon: IconName
}[] = [
  { tab: 'home', label: 'Home', icon: 'home' },
  { tab: 'plan', label: 'Plan', icon: 'plan' },
  { tab: 'activities', label: 'Activities', icon: 'activities' },
  { tab: 'coach', label: 'Coach', icon: 'coach' },
  { tab: 'progress', label: 'Progress', icon: 'analytics' },
]

/** The name a tab goes by, as its label and in a link back to it. */
export const tabLabel = (tab: Tab): string =>
  TABS.find((each) => each.tab === tab)?.label ?? 'Home'

interface TabBarProps {
  /** The tabs to show, in the bar's order; all five when left out. */
  readonly tabs?: readonly Tab[]
  readonly current: Tab
  readonly onSelect: (tab: Tab) => void
}

/**
 * The five tabs along the bottom of the app, in reach of the thumb. It draws
 * the bar; the app shell decides what each tab opens. Drawn here because native
 * tabs let only their icons, labels and tint change, too little for the design.
 */
export function TabBar({ tabs, current, onSelect }: TabBarProps) {
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-border bg-background px-1 pt-1.5 pb-safe-or-2"
    >
      {TABS.filter(({ tab }) => tabs?.includes(tab) ?? true).map(
        ({ tab, label, icon }) => {
          const selected = tab === current
          return (
            <Pressable
              key={tab}
              testID={`tab-${tab}`}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => onSelect(tab)}
              className="min-h-12 flex-1 items-center justify-center gap-0.5 active:opacity-70"
            >
              <Icon
                name={icon}
                size={22}
                most={1.2}
                colorClassName={selected ? 'accent-accent' : 'accent-muted'}
              />
              <Text
                // iOS keeps tab labels at their size at every text size; five side by side on a 320-point phone fit only at it.
                maxFontSizeMultiplier={1}
                className={`font-sans text-xs ${selected ? 'font-semibold text-accent' : 'font-medium text-muted'}`}
              >
                {label}
              </Text>
            </Pressable>
          )
        }
      )}
    </View>
  )
}
