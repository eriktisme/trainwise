import type { ReactNode } from 'react'

import './globals.css'

export const metadata = {
  title: 'TrainWise console',
  // Never listed anywhere, even if a crawler ever reached it.
  robots: { index: false, follow: false },
}

const RootLayout = ({ children }: { readonly children: ReactNode }) => (
  <html lang="en">
    <body className="m-0 min-h-screen bg-background font-sans text-foreground antialiased">
      {children}
    </body>
  </html>
)

export default RootLayout
