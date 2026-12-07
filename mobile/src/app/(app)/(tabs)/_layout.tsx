import { type BottomTabBarProps, Tabs } from 'expo-router/tabs'

import { AppTabBar } from '@/tabs/app-tab-bar'
import { isTabOn, TAB_ROUTES, TABS } from '@/tabs/tabs'

// Rendered as an element, since the navigator calls `tabBar` as a plain function.
const renderTabBar = (props: BottomTabBarProps) => <AppTabBar {...props} />

// A tab its Stage has not turned on is closed, so not even a link opens it.
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
      {TABS.map((tab) => (
        <Tabs.Protected key={tab} guard={isTabOn(tab)}>
          <Tabs.Screen name={TAB_ROUTES[tab]} />
        </Tabs.Protected>
      ))}
    </Tabs>
  )
}
