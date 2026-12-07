import { Tabs } from 'expo-router/tabs'

import { AppTabBar } from '@/tabs/app-tab-bar'
import { isTabOn, TAB_ROUTES, TABS } from '@/tabs/tabs'

// A tab its Stage has not turned on is closed, so not even a link opens it.
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={AppTabBar}>
      {TABS.map((tab) => (
        <Tabs.Protected key={tab} guard={isTabOn(tab)}>
          <Tabs.Screen name={TAB_ROUTES[tab]} />
        </Tabs.Protected>
      ))}
    </Tabs>
  )
}
