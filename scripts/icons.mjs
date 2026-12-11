/**
 * Writes `apps/web/public/manifest.webmanifest` and the icons next to it. The
 * artwork is the same mark as `LogoMark`, rasterised through the Playwright
 * browser that the e2e suite already ships, so the app and its icons agree.
 *
 * The mark is the native app's tile (`gvm-nativ`'s `logo-icon.svg`): a single
 * monoline W on a rounded square, never a circle. Android launchers apply
 * their own adaptive mask (circle, squircle, rounded square) to the maskable
 * icon, so that variant is full-bleed with the W inside the 80% safe circle;
 * the rounded-square icons are for every surface that shows artwork as-is
 * (favicon, Windows/Linux, iOS via apple-touch-icon). The maskable art is
 * kept deliberately compact so the mark does not feel oversized next to other
 * apps, and full-bleed so the Android splash shows a big, solid tile instead
 * of a small circle floating in background-coloured padding.
 *
 * Run: node scripts/icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = resolve(root, 'apps/web/public')
const iconDir = resolve(publicDir, 'icons')
mkdirSync(iconDir, { recursive: true })

const COLORS = {
  // The native tile colour (`logo-icon.svg`), not the web default accent:
  // these static icons are what installers and browsers show before the app
  // (and its accent) loads, so they match the native app icon pixel for pixel.
  accent: '#2b2350',
  background: '#f6f4ef',
  foreground: '#fffdf7',
}

/** The monoline "W" — copied from `LogoMark` / the native `logo-icon.svg`. */
const W = `
  <path d="M11 16L22.5 48L32 25L41.5 48L53 16" fill="none" stroke="${COLORS.foreground}" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/>
`

/**
 * @param {number} size edge length in pixels
 * @param {'rounded'|'full'|'maskable'} style rounded-square card for surfaces
 *   that show the artwork as-is, edge-to-edge for iOS (which applies its own
 *   corner radius), and a full-bleed tile for the Android adaptive mask.
 *
 * Rounded icons reuse the native tile exactly as drawn (inset plate, corner
 * radius 15, unscaled W). The maskable one shrinks the W to 0.86, which keeps
 * every stroke inside the 80% safe circle.
 */
function artwork(size, style) {
  const scale = { rounded: 1, full: 1, maskable: 0.86 }[style]
  const plate =
    style === 'rounded'
      ? `<rect x="2" y="2" width="60" height="60" rx="15" fill="${COLORS.accent}"/>`
      : `<rect width="64" height="64" fill="${COLORS.accent}"/>`
  const mark =
    scale === 1 ? W : `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${W}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${plate}${mark}</svg>`
}

const MANIFEST = {
  // The installed Android splash screen prints `name` under the icon. Keep it
  // blank (a zero-width space, because the field must be non-empty) so only
  // the mark shows; `short_name` still labels the launcher.
  name: '\u200B',
  short_name: 'Wortschatz',
  description: 'German vocabulary manager for Persian-speaking learners.',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-384.png', sizes: '384x384', type: 'image/png', purpose: 'maskable' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  theme_color: COLORS.background,
  background_color: COLORS.background,
  display: 'standalone',
  start_url: '/',
}

// `CHROMIUM_PATH` lets a machine reuse its system Chromium; the default is the
// Playwright-managed browser that `npm run test:e2e` already needs.
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
)
const page = await browser.newPage()

for (const [name, size, style] of [
  ['icon-192.png', 192, 'rounded'],
  ['icon-512.png', 512, 'rounded'],
  ['maskable-384.png', 384, 'maskable'],
  ['maskable-512.png', 512, 'maskable'],
  ['apple-touch-icon.png', 180, 'full'],
  ['favicon-32.png', 32, 'rounded'],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}</style>${artwork(size, style)}`,
  )
  await page.screenshot({ path: resolve(iconDir, name), omitBackground: true })
}

await browser.close()

writeFileSync(resolve(iconDir, 'favicon.svg'), artwork(64, 'rounded'))
writeFileSync(
  resolve(publicDir, 'manifest.webmanifest'),
  `${JSON.stringify(MANIFEST, null, 2).replace('"\u200B"', '"\\u200B"')}\n`,
)

console.log('[icons] wrote', 'manifest.webmanifest', 'and 7 files under icons/')
