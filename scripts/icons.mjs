/**
 * Writes `apps/web/public/manifest.webmanifest` and the icons next to it. The
 * artwork is the same mark as `LogoMark`, rasterised through the Playwright
 * browser that the e2e suite already ships, so the app and its icons agree.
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
  accent: '#5563c1',
  background: '#f6f4ef',
  der: '#4c7bd9',
  die: '#d4607a',
  das: '#4fae86',
  derSoft: '#e6eefb',
  dieSoft: '#fbe8ed',
  dasSoft: '#e4f4ec',
}

/** The open book, its "W", and the der/die/das dots — copied from LogoMark. */
const BOOK = `
  <path d="M32 25.5c-3.6-2.9-8.4-4.4-13.4-4.4H15v21.4h3.4c5 0 9.9 1.5 13.6 4.4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M32 25.5c3.6-2.9 8.4-4.4 13.4-4.4H49v21.4h-3.4c-5 0-9.9 1.5-13.6 4.4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M35 30.5 38.5 37.5 42 30.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M42 30.5 45.5 37.5 49 30.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="26" cy="50" r="3" fill="${COLORS.derSoft}"/>
  <circle cx="32" cy="50" r="3" fill="${COLORS.dieSoft}"/>
  <circle cx="38" cy="50" r="3" fill="${COLORS.dasSoft}"/>
  <circle cx="26" cy="50" r="1.6" fill="${COLORS.der}"/>
  <circle cx="32" cy="50" r="1.6" fill="${COLORS.die}"/>
  <circle cx="38" cy="50" r="1.6" fill="${COLORS.das}"/>
`

/**
 * @param {number} size edge length in pixels
 * @param {'rounded'|'maskable'} style rounded card for normal icons, edge to
 *   edge artwork for the maskable one so any launcher shape stays legible
 */
function artwork(size, style) {
  const plate =
    style === 'maskable'
      ? `<rect width="64" height="64" fill="${COLORS.accent}"/>`
      : `<rect x="2" y="2" width="60" height="60" rx="16" fill="${COLORS.accent}"/>`
  const mark =
    style === 'maskable'
      ? `<g transform="translate(32 32) scale(0.74) translate(-32 -32)">${BOOK}</g>`
      : BOOK
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${plate}${mark}</svg>`
}

const MANIFEST = {
  name: 'Wortschatz — German vocabulary for Persian speakers',
  short_name: 'Wortschatz',
  description: 'German vocabulary manager for Persian-speaking learners.',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  theme_color: COLORS.background,
  background_color: COLORS.background,
  display: 'standalone',
  start_url: '/',
}

const browser = await chromium.launch()
const page = await browser.newPage()

for (const [name, size, style] of [
  ['icon-192.png', 192, 'rounded'],
  ['icon-512.png', 512, 'rounded'],
  ['maskable-512.png', 512, 'maskable'],
  ['apple-touch-icon.png', 180, 'maskable'],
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
writeFileSync(resolve(publicDir, 'manifest.webmanifest'), `${JSON.stringify(MANIFEST, null, 2)}\n`)

console.log('[icons] wrote', 'manifest.webmanifest', 'and 6 files under icons/')
