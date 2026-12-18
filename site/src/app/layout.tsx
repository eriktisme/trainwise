import favicon from '@repo/brand/logo/favicon.svg?url'
import type { ReactNode } from 'react'

import '@fontsource-variable/inter'

import './globals.css'

const TITLE = "TrainWise - See how ready you'll be on race day"
const DESCRIPTION =
  'TrainWise forecasts each race as a range, says how sure it is and what would help, and plans the weeks between here and there. Join the beta for an invite.'

// Untyped, since `next` is not a package here; the head spec checks what it renders.
export const metadata = {
  metadataBase: new URL('https://trainwise.dev'),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  icons: { icon: { url: favicon, type: 'image/svg+xml' } },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'TrainWise',
    title: TITLE,
    description: DESCRIPTION,
    locale: 'en',
  },
}

const RootLayout = ({ children }: { readonly children: ReactNode }) => (
  <html lang="en">
    <body className="m-0 bg-background font-sans text-foreground antialiased">
      {children}
    </body>
  </html>
)

export default RootLayout
