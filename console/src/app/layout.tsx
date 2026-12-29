import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import favicon from '@repo/brand/logo/favicon.svg?url'
import type { ReactNode } from 'react'
import { preload } from 'react-dom'

import { OpenedAthletes } from './athletes/[id]/opened-athletes'
import './globals.css'

export const metadata = {
  title: 'TrainWise console',
  icons: { icon: { url: favicon, type: 'image/svg+xml' } },
  // Never listed anywhere, even if a crawler ever reached it.
  robots: { index: false, follow: false },
}

const RootLayout = ({ children }: { readonly children: ReactNode }) => {
  // web.css names the same file, which resolves only while the console depends on the font package itself.
  preload(inter, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
  return (
    <html lang="en">
      <body className="m-0 min-h-screen bg-background font-sans text-foreground antialiased">
        <OpenedAthletes>{children}</OpenedAthletes>
      </body>
    </html>
  )
}

export default RootLayout
