import { mkdir } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const SHOTS = 'docs/screenshots'

/**
 * A fresh profile on an empty library: sign in, reach the import and export
 * screen, take it in on both a phone and a desktop, and copy the AI prompt.
 */
test('the import and export screen works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')

  const name = `Playwright ${Date.now().toString(36)}`
  await page.getByLabel('New profile').fill(name)
  await page.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()

  await page.goto('/import')
  await expect(page.getByRole('tab', { name: 'AI answer' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Word list' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Backup file' })).toBeVisible()

  await page.getByRole('tab', { name: 'Word list' }).click()
  await page.getByLabel('German words').fill('Bahnhof\nwarten')
  await expect(page.getByText('2 words to look up')).toBeVisible()
  await page.getByRole('button', { name: 'Copy AI prompt' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('AI prompt copied')

  // Screenshot the resting state, once the confirmation has said its piece.
  await expect(page.getByRole('status')).toBeHidden({ timeout: 6_000 })

  await mkdir(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/import-mobile-390x844.png`, fullPage: true })

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/import-desktop-1440x900.png`, fullPage: true })
})
