import dark from '@repo/brand/logo/lockup-dark.svg?url'
import light from '@repo/brand/logo/lockup.svg?url'

// Both lockups' viewBox, so the image holds its width before the SVG arrives.
const RATIO = 237.71 / 40

/** The mark beside the name, in the visitor's theme. */
export const Lockup = ({ height }: { readonly height: number }) => (
  <picture>
    <source srcSet={dark} media="(prefers-color-scheme: dark)" />
    <img
      src={light}
      alt="TrainWise"
      width={Math.round(height * RATIO * 100) / 100}
      height={height}
      className="block"
    />
  </picture>
)
