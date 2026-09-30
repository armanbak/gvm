/**
 * Copies the two primary woff2 files out of the @fontsource packages into
 * `apps/web/public/fonts/` so that index.html can preload them with stable,
 * unhashed URLs that match the @font-face src used by the app CSS.
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const files = [
  ['@fontsource/inter/files/inter-latin-400-normal.woff2', 'inter-latin-400.woff2'],
  ['@fontsource/vazirmatn/files/vazirmatn-arabic-400-normal.woff2', 'vazirmatn-arabic-400.woff2'],
]

const outDir = resolve(root, 'apps/web/public/fonts')
mkdirSync(outDir, { recursive: true })

let copied = 0
for (const [src, dest] of files) {
  const from = resolve(root, 'node_modules', src)
  if (!existsSync(from)) {
    console.warn(`[fonts] missing ${src} (run npm install)`)
    continue
  }
  copyFileSync(from, resolve(outDir, dest))
  copied += 1
}
console.log(`[fonts] ${copied} file(s) copied to apps/web/public/fonts`)
