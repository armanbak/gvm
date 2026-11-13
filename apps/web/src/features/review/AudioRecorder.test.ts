import { describe, expect, it } from 'vitest'
import { microphoneErrorMessage } from './AudioRecorder'

describe('microphoneErrorMessage', () => {
  it('explains a blocked permission and points to the address bar', () => {
    const message = microphoneErrorMessage(new DOMException('denied', 'NotAllowedError'))
    expect(message).toContain('address bar')
    expect(message).toContain('upload a recording')
  })

  it('names a missing microphone', () => {
    expect(microphoneErrorMessage(new DOMException('none', 'NotFoundError'))).toContain(
      'No microphone was found',
    )
  })

  it('names a microphone that another app is using', () => {
    expect(microphoneErrorMessage(new DOMException('busy', 'NotReadableError'))).toContain(
      'busy in another app',
    )
  })

  it('falls back to a permission check for an unknown failure', () => {
    expect(microphoneErrorMessage(new Error('boom'))).toContain('permission')
  })
})
