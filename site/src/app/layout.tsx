import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import favicon from '@repo/brand/logo/favicon.svg?url'
import type { ReactNode } from 'react'
import { preload } from 'react-dom'

import './globals.css'

const TITLE = 'TrainWise - See your likely race time, months before race day'
const DESCRIPTION =
  'TrainWise forecasts each race as a range, says how sure it is and what would help, and plans the weeks between here and there. Join the beta for an invite.'

// Untyped, since `next` is not a package here; the head spec checks what it renders.
export const metadata = {
  metadataBase: new URL('https://trainwise.dev'),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  // The SVG follows the visitor's theme; the ICO is for browsers without SVG icons, the PNG for an iPhone's home screen.
  icons: {
    icon: [
      { url: favicon, type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'TrainWise',
    title: TITLE,
    description: DESCRIPTION,
    locale: 'en_US',
  },
  twitter: { card: 'summary', title: TITLE, description: DESCRIPTION },
}

const RootLayout = ({ children }: { readonly children: ReactNode }) => {
  // Fetched with the page rather than after the stylesheet, the same file globals.css names.
  preload(inter, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
  return (
    <html lang="en-US">
      <body className="m-0 bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  )
}

export default RootLayout
