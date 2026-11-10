import { expect, test, type Page } from '@playwright/test'

/** The four widths the design was checked at, phone through desktop. */
const SIZES = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]

const ROUTES = [
  '/library',
  '/read',
  '/learn',
  '/learn?tab=quiz',
  '/learn?tab=verbs',
  '/learn?tab=exams',
  '/lab',
  '/review',
  '/categories',
  '/settings',
  '/import',
]
const PHONE = 768

async function signIn(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByLabel('New profile')).toBeVisible()
  await page.waitForTimeout(700)
  const demo = page.getByRole('button', { name: /Demo/ })
  if ((await demo.count()) > 0) {
    await demo.first().click()
  } else {
    await page.getByLabel('New profile').fill(`Layout ${Date.now().toString(36)}`)
    await page.getByRole('button', { name: 'Add' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()
}

async function navEdge(page: Page): Promise<{ bottom: number; height: number }> {
  const box = await page.locator('.bottom-nav').boundingBox()
  if (!box) throw new Error('the bottom bar is missing')
  return { bottom: box.y + box.height, height: box.height }
}

/** The bar's bottom edge against the bottom of the viewport, in pixels. */
async function barOffset(page: Page): Promise<number> {
  const [{ bottom }, innerHeight] = await Promise.all([
    navEdge(page),
    page.evaluate(() => window.innerHeight),
  ])
  return bottom - innerHeight
}

test('every page fits its width and keeps the bottom bar on the viewport', async ({ page }) => {
  test.setTimeout(120_000)
  await signIn(page)

  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  for (const size of SIZES) {
    await page.setViewportSize(size)
    for (const route of ROUTES) {
      await page.goto(route)
      await page.waitForTimeout(500)

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(
        overflow,
        `${route} at ${size.width}px overflows by ${overflow}px`,
      ).toBeLessThanOrEqual(0)

      if (size.width >= PHONE) continue
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect
        .poll(() => barOffset(page), { message: `bar at the top of ${route}` })
        .toBeCloseTo(0, 0)
      expect((await navEdge(page)).height).toBeCloseTo(64, 0)

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(300)
      await expect
        .poll(() => barOffset(page), { message: `bar at the bottom of ${route}` })
        .toBeCloseTo(0, 0)
    }
  }

  expect(errors).toEqual([])
})
