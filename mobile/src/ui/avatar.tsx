import { Image, Text, View } from 'react-native'

interface AvatarProps {
  /** The picture the person chose, if any. */
  readonly imageUrl?: string
  /** One or two letters from their name, shown until and unless the picture loads. */
  readonly initials: string
}

/**
 * A person's picture in a 44-point circle. The initials sit underneath, so
 * a picture that never loads leaves them showing rather than an empty disc.
 */
export function Avatar({ imageUrl, initials }: AvatarProps) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="size-11 items-center justify-center overflow-hidden rounded-full bg-accent-soft"
    >
      <Text
        className="font-sans text-base font-semibold text-accent"
        maxFontSizeMultiplier={1}
      >
        {initials}
      </Text>
      {imageUrl === undefined ? null : (
        <Image
          source={{ uri: imageUrl }}
          accessibilityIgnoresInvertColors
          className="absolute inset-0 size-11"
        />
      )}
    </View>
  )
}
