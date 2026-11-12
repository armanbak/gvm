/**
 * Where floating overlays (player settings, word bubbles, selection toolbars)
 * must portal so they stay above the player.
 *
 * A native fullscreen element and a modal pseudo-fullscreen dialog both live in
 * the browser's top layer. Portaling to `document.body` in either case leaves
 * the overlay hidden and inert behind the player, so every floating layer asks
 * this helper for the current top-layer owner.
 */
export function topLayerTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return (
    (document.fullscreenElement as HTMLElement | null) ??
    document.querySelector<HTMLElement>('dialog.video-pseudo-fullscreen') ??
    document.body
  )
}
