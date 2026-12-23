import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import favicon from '@repo/brand/logo/favicon.svg?url'
import { Toaster } from '@repo/ui/components/sonner'
import type { ReactNode } from 'react'
import { preload } from 'react-dom'

import './globals.css'

const TITLE =
  "TrainWise - Running, riding and strength, planned as one body's training"
const DESCRIPTION =
  'TrainWise plans your running, riding and strength from one Training Load, says why each Workout is on its day, and changes nothing until you accept it.'
// The hero's headline beside its example Week. Reddit and X keep the first image they saw at an address, so a new picture gets a new file name.
const SHARE_IMAGE = {
  url: '/share-one-plan.png',
  width: 1200,
  height: 630,
  alt: "Running, riding and strength, planned as one body's training, beside an example Week of TrainWise's plan.",
}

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
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE],
  },
}

const RootLayout = ({ children }: { readonly children: ReactNode }) => {
  // Fetched with the page rather than after the stylesheet, the same file globals.css names.
  preload(inter, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
  return (
    <html lang="en-US">
      <body className="m-0 bg-background font-sans text-foreground antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  )
}

export default RootLayout
