import { type BottomTabBarProps, Tabs } from 'expo-router/tabs'
import { View } from 'react-native'

import { openTappedNotifications } from '@/notifications/notifier'
import { useCoachTabOn } from '@/tabs/dev-settings'
import { AppTabBar } from '@/tabs/app-tab-bar'
import { isTabOn, TAB_ROUTES, TABS } from '@/tabs/tabs'

// Rendered as an element, since the navigator calls `tabBar` as a plain function.
const renderTabBar = (props: BottomTabBarProps) => <AppTabBar {...props} />

// A tab its Stage has not turned on is closed, so not even a link opens it.
export default function TabsLayout() {
  const coachOn = useCoachTabOn()
  return (
    // The tabs show once setup is done, so a tapped Notification opens its Proposal over Home.
    <View className="flex-1" ref={openTappedNotifications}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
        {TABS.map((tab) => (
          <Tabs.Protected
            key={tab}
            guard={tab === 'coach' ? coachOn : isTabOn(tab)}
          >
            <Tabs.Screen name={TAB_ROUTES[tab]} />
          </Tabs.Protected>
        ))}
      </Tabs>
    </View>
  )
}
