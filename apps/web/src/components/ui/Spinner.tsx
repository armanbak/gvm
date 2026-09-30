/** Small indeterminate spinner used for route and request loading states. */
export function Spinner({ size = 24 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-border border-t-accent"
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}
