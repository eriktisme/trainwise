'use client'

import type { CSSProperties } from 'react'
import { Toaster as Sonner, toast, type ToasterProps } from 'sonner'

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="system"
      position="bottom-center"
      duration={8000}
      style={
        {
          '--normal-bg': 'var(--color-sheet)',
          '--normal-text': 'var(--color-foreground)',
          '--normal-border': 'var(--color-sheet-border)',
          '--border-radius': '12px',
          fontFamily: 'inherit',
        } as CSSProperties
      }
      toastOptions={{ classNames: { icon: 'text-danger' } }}
      {...props}
    />
  )
}

export { Toaster, toast }
