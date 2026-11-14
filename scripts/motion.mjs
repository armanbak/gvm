#!/usr/bin/env node
/*
 * Render the Wortschatz how-to motion graphic to MP4.
 *
 * The composition in docs/motion/how-to.html is a paused, seekable Web
 * Animations timeline. We record it once in Chromium at 1080x1920, trim the
 * browser start-up lead-in, and encode a web-friendly H.264 MP4. A still from
 * the outro is saved next to it as the poster.
 *
 * Run with:  npm run motion
 * Video recording uses Playwright's own ffmpeg build:
 *   npx playwright install ffmpeg
 * On machines without Playwright's bundled browser:
 *   CHROMIUM_PATH=/usr/bin/chromium npm run motion
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pageUrl = pathToFileURL(join(root, 'docs/motion/how-to.html')).href
const outDir = join(root, 'docs/motion')
const outFile = join(outDir, 'wortschatz-how-to.mp4')
const posterFile = join(outDir, 'poster.png')
const DURATION = 50

mkdirSync(outDir, { recursive: true })
const tempDir = mkdtempSync(join(tmpdir(), 'wortschatz-motion-'))

for (const command of ['ffmpeg', 'ffprobe']) {
  try {
    execFileSync(command, ['-version'], { stdio: 'ignore' })
  } catch {
    console.error(`[motion] ${command} is required; install it and re-run.`)
    process.exit(1)
  }
}

const executablePath = process.env.CHROMIUM_PATH
const launchOptions = executablePath ? { executablePath } : {}

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: 'inherit', ...options })
}

const browser = await chromium.launch(launchOptions)
try {
  console.log('[motion] recording 1080x1920 …')
  let context
  try {
    context = await browser.newContext({
      viewport: { width: 1080, height: 1920 },
      deviceScaleFactor: 1,
      recordVideo: { dir: tempDir, size: { width: 1080, height: 1920 } },
    })
  } catch (error) {
    if (/ffmpeg/i.test(error?.message ?? '')) {
      throw new Error(
        'Playwright needs its own ffmpeg build to record video.\n' +
          'Run `npx playwright install ffmpeg`, then re-run `npm run motion`.',
      )
    }
    throw error
  }

  const page = await context.newPage()
  await page.goto(`${pageUrl}?record`)
  await page.waitForFunction(() => window.__motion?.ready, null, { timeout: 30_000 })
  await page.waitForFunction(() => window.__motionDone === true, null, { timeout: 70_000 })

  const video = page.video()
  await context.close()
  const webm = await video.path()
  console.log(`[motion] recorded ${webm}`)

  const probed = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', webm],
    { encoding: 'utf8' },
  )
  const recorded = Number(probed.trim())
  // Video recording starts when the page is created, so the recorded file is
  // longer than the 50 s composition. Anchor the trim to the end instead of
  // guessing a start-up delay; the final frame is the end of the timeline.
  const lead = Math.max(0, recorded - DURATION - 0.05)
  console.log(`[motion] recorded ${recorded.toFixed(2)} s, trimming ${lead.toFixed(2)} s lead-in`)

  run('ffmpeg', [
    '-y',
    '-ss', lead.toFixed(3),
    '-i', webm,
    '-t', String(DURATION),
    '-vf', 'fps=30,format=yuv420p',
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '18',
    '-movflags', '+faststart',
    outFile,
  ])
  console.log(`[motion] wrote ${outFile}`)

  const posterContext = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
  })
  const poster = await posterContext.newPage()
  await poster.goto(`${pageUrl}?record&t=47.5`)
  await poster.waitForFunction(() => window.__motion?.ready, null, { timeout: 30_000 })
  await poster.waitForTimeout(150)
  await poster.screenshot({ path: posterFile })
  await posterContext.close()
  console.log(`[motion] wrote ${posterFile}`)
} finally {
  await browser.close()
  rmSync(tempDir, { recursive: true, force: true })
}

if (!existsSync(outFile)) {
  throw new Error('motion renderer finished without writing an MP4')
}
