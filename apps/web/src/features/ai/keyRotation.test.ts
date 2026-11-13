import { beforeEach, describe, expect, it } from 'vitest'
import { nextInteractiveKeyOffset, resetInteractiveKeyOffset } from './keyRotation'

describe('nextInteractiveKeyOffset', () => {
  beforeEach(() => {
    resetInteractiveKeyOffset()
  })

  it('advances one slot per lookup so consecutive taps use different keys', () => {
    const first = nextInteractiveKeyOffset()
    expect(nextInteractiveKeyOffset()).toBe(first + 1)
    expect(nextInteractiveKeyOffset()).toBe(first + 2)
  })

  it('stays inside the request schema limit', () => {
    for (let index = 0; index < 5000; index += 1) {
      expect(nextInteractiveKeyOffset()).toBeLessThanOrEqual(1_000_000)
    }
  })
})
