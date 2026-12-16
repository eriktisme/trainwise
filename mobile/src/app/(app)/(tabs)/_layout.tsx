import { type BottomTabBarProps, Tabs } from 'expo-router/tabs'
import { View } from 'react-native'

import { openTappedNotifications } from '@/notifications/notifier'
import { AppTabBar } from '@/tabs/app-tab-bar'
import { TAB_ROUTES, TABS } from '@/tabs/tabs'

// Rendered as an element, since the navigator calls `tabBar` as a plain function.
const renderTabBar = (props: BottomTabBarProps) => <AppTabBar {...props} />

export default function TabsLayout() {
  return (
    // The tabs show once setup is done, so a tapped Notification opens its Proposal over Home.
    <View className="flex-1" ref={openTappedNotifications}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
        {TABS.map((tab) => (
          <Tabs.Screen key={tab} name={TAB_ROUTES[tab]} />
        ))}
      </Tabs>
    </View>
  )
}
