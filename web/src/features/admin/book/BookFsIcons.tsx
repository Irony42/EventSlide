import type { ReactNode } from 'react'

/** The glyphs of the full-screen editor: 24 px, a 1.8 stroke, `currentColor`. Decorative (their button has the name). */
function Glyph({ children }: { readonly children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function EnterIcon() {
  return (
    <Glyph>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Glyph>
  )
}

export function ExitIcon() {
  return (
    <Glyph>
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    </Glyph>
  )
}

export function PagesIcon() {
  return (
    <Glyph>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M12 5v14" />
    </Glyph>
  )
}

export function CaptionIcon() {
  return (
    <Glyph>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9h8M8 12h5" />
    </Glyph>
  )
}

export function LayoutIcon() {
  return (
    <Glyph>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 11h18M11 11v9" />
    </Glyph>
  )
}

export function ReplaceIcon() {
  return (
    <Glyph>
      <path d="M4 8h14l-3-3M20 16H6l3 3" />
    </Glyph>
  )
}

export function SwapIcon() {
  return (
    <Glyph>
      <path d="M8 4 4 8l4 4M4 8h11M16 20l4-4-4-4M20 16H9" />
    </Glyph>
  )
}

export function CropIcon() {
  return (
    <Glyph>
      <path d="M7 3v14h14M3 7h14v14" />
    </Glyph>
  )
}

export function EnlargeIcon() {
  return (
    <Glyph>
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </Glyph>
  )
}

export function ShrinkIcon() {
  return (
    <Glyph>
      <path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />
    </Glyph>
  )
}

export function CoverIcon() {
  return (
    <Glyph>
      <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </Glyph>
  )
}

export function RemoveIcon() {
  return (
    <Glyph>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Glyph>
  )
}

export function CloseIcon() {
  return (
    <Glyph>
      <path d="m6 6 12 12M18 6 6 18" />
    </Glyph>
  )
}
