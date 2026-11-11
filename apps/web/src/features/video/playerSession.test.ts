import { beforeEach, describe, expect, it } from 'vitest'
import { readPlayerSession, writePlayerSession } from './playerSession'

const KEY = 'wortschatz.playerSession.v1'

beforeEach(() => {
  sessionStorage.clear()
})

describe('player session preferences', () => {
  it('starts empty and ignores corrupt storage', () => {
    expect(readPlayerSession()).toEqual({})
    sessionStorage.setItem(KEY, '{not json')
    expect(readPlayerSession()).toEqual({})
  })

  it('merges patches so speed and quality survive together', () => {
    writePlayerSession({ playbackRate: 1.25 })
    writePlayerSession({ quality: '720p' })

    expect(readPlayerSession()).toEqual({ playbackRate: 1.25, quality: '720p' })
  })

  it('drops values of the wrong type', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ playbackRate: 'fast', quality: 42 }))
    expect(readPlayerSession()).toEqual({ playbackRate: undefined, quality: undefined })
  })
})
