import dark from '@repo/brand/logo/lockup-dark.svg?url'
import light from '@repo/brand/logo/lockup.svg?url'

// Both lockups' viewBox, so the image holds its width before the SVG arrives.
const RATIO = 237.71 / 40

export const Lockup = ({
  height,
  className = 'block',
}: {
  readonly height: number
  readonly className?: string
}) => (
  <picture>
    <source srcSet={dark} media="(prefers-color-scheme: dark)" />
    <img
      src={light}
      alt="TrainWise"
      width={Math.round(height * RATIO * 100) / 100}
      height={height}
      className={className}
    />
  </picture>
)
