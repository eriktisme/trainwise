import dark from '@repo/brand/logo/lockup-dark.svg'
import light from '@repo/brand/logo/lockup.svg'

/** The mark beside the name, in the visitor's theme. */
export const Lockup = ({ height }: { readonly height: number }) => (
  <picture>
    <source srcSet={dark.src} media="(prefers-color-scheme: dark)" />
    <img
      src={light.src}
      alt="TrainWise"
      height={height}
      width={Math.round((light.width / light.height) * height)}
      className="block w-auto"
      style={{ height }}
    />
  </picture>
)
