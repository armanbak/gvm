import { describe, expect, it } from 'vitest'
import {
  isSupportedImageType,
  MAX_IMAGE_DIMENSION,
  targetDimensions,
} from './imageDownscale'

describe('isSupportedImageType', () => {
  it('accepts the documented Gemini inline types', () => {
    for (const mime of ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']) {
      expect(isSupportedImageType(mime)).toBe(true)
    }
  })

  it('rejects anything else, case-insensitively', () => {
    expect(isSupportedImageType('image/gif')).toBe(false)
    expect(isSupportedImageType('application/pdf')).toBe(false)
    expect(isSupportedImageType('')).toBe(false)
    expect(isSupportedImageType('IMAGE/JPEG')).toBe(true)
  })
})

describe('targetDimensions', () => {
  it('leaves small photos untouched', () => {
    expect(targetDimensions(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('fits the long edge to the cap without upscaling', () => {
    expect(targetDimensions(3200, 2400)).toEqual({
      width: MAX_IMAGE_DIMENSION,
      height: 1200,
    })
    expect(targetDimensions(1000, 4000)).toEqual({ width: 400, height: MAX_IMAGE_DIMENSION })
  })
})
