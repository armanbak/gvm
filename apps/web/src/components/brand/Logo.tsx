/**
 * The Wortschatz mark — the native app's mark (`gvm-nativ`'s `logo.tsx` and
 * `assets/images/logo-icon.svg`): a single monoline W, one continuous stroke
 * with rounded joins and terminals, on a flat tile. Nothing else. The tile
 * follows the accent colour so custom palettes still recolour it, as on
 * native; the static icons rasterise the same geometry (see
 * scripts/icons.mjs), so the mark never reads as a circle.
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
      <rect x="2" y="2" width="60" height="60" rx="15" fill="var(--accent)" />
      <path
        d="M11 16L22.5 48L32 25L41.5 48L53 16"
        fill="none"
        stroke="#FFFDF7"
        strokeWidth="5.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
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
