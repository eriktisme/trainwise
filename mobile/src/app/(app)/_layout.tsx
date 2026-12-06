import { Stack } from 'expo-router'

// Every screen here is for a signed-in person; the root layout keeps everyone else out.
export default function SignedInLayout() {
  return <Stack screenOptions={{ headerShown: false }} />
}
