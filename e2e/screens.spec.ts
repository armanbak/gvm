import { mkdir } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** `SHOTS_DIR` picks the folder, `SHOTS_SIZES` the viewports, e.g. `360x740,390x844`. */
const DIR = process.env.SHOTS_DIR ?? 'docs/screenshots/after'
const SIZES = (process.env.SHOTS_SIZES ?? '390x844,1440x900').split(',').map((spec) => {
  const [width, height] = spec.split('x').map(Number)
  return { width: width!, height: height! }
})

const PAGES: [name: string, path: string][] = [
  ['library', '/library'],
  ['read', '/read'],
  ['learn', '/learn'],
  ['learn-quiz', '/learn?tab=quiz'],
  ['learn-verbs', '/learn?tab=verbs'],
  ['learn-exams', '/learn?tab=exams'],
  ['review', '/review'],
  ['categories', '/categories'],
  ['settings', '/settings'],
  ['import', '/import'],
]

async function signIn(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByLabel('New profile')).toBeVisible()
  // The profile list arrives with the first query; do not race it.
  await page.waitForTimeout(700)
  const demo = page.getByRole('button', { name: /Demo/ })
  if ((await demo.count()) > 0) {
    await demo.first().click()
  } else {
    await page.getByLabel('New profile').fill('Screens')
    await page.getByRole('button', { name: 'Add' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()
}

test('capture screenshots', async ({ page }) => {
  await signIn(page)
  await mkdir(DIR, { recursive: true })

  for (const { width, height } of SIZES) {
    await page.setViewportSize({ width, height })
    for (const [name, path] of PAGES) {
      await page.goto(path)
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${DIR}/${name}-${width}x${height}.png` })
    }
  }
})
