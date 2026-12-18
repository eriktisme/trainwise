import favicon from '@repo/brand/logo/favicon.svg'
import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import type { ReactNode } from 'react'

import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

const TITLE = "TrainWise - See how ready you'll be on race day"
const DESCRIPTION =
  'TrainWise forecasts each race as a range, says how sure it is and what would help, and plans the weeks between here and there. Join the beta for an invite.'

export const metadata: Metadata = {
  metadataBase: new URL('https://trainwise.dev'),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  icons: { icon: { url: favicon.src, type: 'image/svg+xml' } },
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
  <html lang="en" className={inter.variable}>
    <body className="m-0 bg-background font-sans text-foreground antialiased">
      {children}
    </body>
  </html>
)

export default RootLayout
