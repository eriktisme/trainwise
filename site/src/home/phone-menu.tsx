'use client'

import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from '@repo/ui/components/popover'

export interface MenuLink {
  readonly name: string
  readonly href: string
  readonly about: string
  readonly current: boolean
}

const Icon = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <path
      d="M3 7 H19 M3 15 H19"
      className="group-data-[state=open]:hidden"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M5 5 L17 17 M17 5 L5 17"
      className="group-data-[state=closed]:hidden"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
)

/** Every page of the site on a phone, over the whole page below the header. */
export const PhoneMenu = ({
  links,
}: {
  readonly links: readonly MenuLink[]
}) => (
  // Not modal, which would keep the cursor from the form when Join the beta is tapped over the open menu.
  <Popover>
    <PopoverTrigger
      aria-label="Menu"
      className="group -mr-[11px] flex size-11 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-foreground sm:hidden"
    >
      <Icon />
    </PopoverTrigger>
    <PopoverContent
      id="phone-menu"
      aria-label="Menu"
      align="end"
      // From the icon's foot to the header's.
      sideOffset={10}
      collisionPadding={0}
      className="h-(--radix-popover-content-available-height) w-screen gap-0 overflow-y-auto overscroll-contain rounded-none border-x-0 border-b-0 px-5 py-2 shadow-none sm:hidden"
    >
      <nav aria-label="Pages">
        {links.map(({ name, href, about, current }) => (
          <PopoverClose key={href} asChild>
            <a
              href={href}
              aria-current={current ? 'true' : undefined}
              className={`flex min-h-21 flex-col justify-center gap-0.5 border-b border-border no-underline ${current ? 'text-accent' : 'text-foreground'}`}
            >
              <span className="text-2xl font-semibold tracking-[-0.015em]">
                {name}
              </span>
              <span className="text-md text-muted">{about}</span>
            </a>
          </PopoverClose>
        ))}
      </nav>
    </PopoverContent>
  </Popover>
)
