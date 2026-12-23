import { Lockup } from './lockup'
import { COLUMN } from './styles'

export const SiteFooter = ({ feed }: { readonly feed?: string }) => (
  <footer className="border-t border-border">
    <div
      className={`${COLUMN} flex min-h-11 items-center justify-between gap-4 py-4`}
    >
      <Lockup height={20} />
      {feed === undefined ? null : (
        <a
          href={feed}
          className="flex min-h-11 items-center text-md text-muted underline underline-offset-[3px] hover:text-accent"
        >
          RSS
        </a>
      )}
    </div>
  </footer>
)
