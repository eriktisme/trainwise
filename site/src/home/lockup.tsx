import dark from '@repo/brand/logo/lockup-dark.svg?url'
import light from '@repo/brand/logo/lockup.svg?url'

/** The mark beside the name, in the visitor's theme. */
export const Lockup = ({ height }: { readonly height: number }) => (
  <picture>
    <source srcSet={dark} media="(prefers-color-scheme: dark)" />
    <img
      src={light}
      alt="TrainWise"
      className="block w-auto"
      style={{ height }}
    />
  </picture>
)
