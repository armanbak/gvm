/**
 * The Wortschatz mark: a gently rounded square in the accent colour holding a
 * white open book whose right page carries a "W" built from two strokes, with
 * the der/die/das dot trio underneath. The generated app icons use the same
 * gently rounded corner, so the mark never reads as a circle (see
 * scripts/icons.mjs).
 */
interface LogoProps {
  size?: number
  withWordmark?: boolean
  className?: string
}

export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Wortschatz"
      className={className}
    >
      <rect x="2" y="2" width="60" height="60" rx="10" fill="var(--accent)" />
      <path
        d="M32 25.5c-3.6-2.9-8.4-4.4-13.4-4.4H15v21.4h3.4c5 0 9.9 1.5 13.6 4.4"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 25.5c3.6-2.9 8.4-4.4 13.4-4.4H49v21.4h-3.4c-5 0-9.9 1.5-13.6 4.4"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M35 30.5 38.5 37.5 42 30.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M42 30.5 45.5 37.5 49 30.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="26" cy="50" r="3" fill="var(--der-soft)" />
      <circle cx="32" cy="50" r="3" fill="var(--die-soft)" />
      <circle cx="38" cy="50" r="3" fill="var(--das-soft)" />
      <circle cx="26" cy="50" r="1.6" fill="var(--der)" />
      <circle cx="32" cy="50" r="1.6" fill="var(--die)" />
      <circle cx="38" cy="50" r="1.6" fill="var(--das)" />
    </svg>
  )
}

export function Logo({ size = 40, withWordmark = false, className }: LogoProps) {
  if (!withWordmark) return <LogoMark size={size} className={className} />
  return (
    <span className={`inline-flex items-center gap-3 ${className ?? ''}`}>
      <LogoMark size={size} />
      <span className="text-lg font-bold tracking-tight text-text">Wortschatz</span>
    </span>
  )
}
