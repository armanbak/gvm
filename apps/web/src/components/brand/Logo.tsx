/**
 * The Wortschatz mark — the native app's mark (`gvm-nativ`'s `logo.tsx` and
 * `assets/images/logo-icon.svg`): a flowing cursive w, one smooth handwritten
 * stroke with rounded valleys, in white on a subtle gradient tile. One
 * geometry everywhere. In-app the gradient follows the accent colour
 * (`--accent` to `--accent-strong`, so custom palettes still recolour it, as
 * on native); the static icons use the fixed brand gradient instead (see
 * scripts/icons.mjs). The tile is a rounded square, never a circle.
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
      <defs>
        <linearGradient id="logo-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-strong)" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#logo-tile)" />
      {/* Matrix = scale 0.68 about (32, 33): the same reduced w as the
          launcher icon, so terminals clear every system mask. */}
      <g transform="matrix(0.68 0 0 0.68 10.24 11.24)">
        <path
          d="M12.5 14.5C14.5 26 17 38 20.5 44.5C22 47.5 25 47 26.5 43.5C28.5 38 30 31 31.5 28C32.5 25.5 34 26 34.8 30C36 36 37.5 41 39.5 44.5C41 47.5 44 47 45.5 43.5C47.5 37 49.5 25 51.5 14.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="6.2"
          strokeLinecap="round"
        />
      </g>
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
