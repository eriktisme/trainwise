import { Text, View } from 'react-native'

export default function Home() {
  return (
    <View className="flex-1 items-center justify-center bg-background px-8">
      <Text
        accessibilityRole="header"
        className="text-4xl font-bold text-foreground"
      >
        TrainWise
      </Text>
    </View>
  )
}
