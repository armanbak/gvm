import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_PROMPT, CopyPromptButton, PROMPT_PLACEHOLDER } from './CopyPromptButton'

const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)

beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.restoreAllMocks()
})

describe('CopyPromptButton', () => {
  it('copies a prompt another model can read, and says so', async () => {
    render(<CopyPromptButton />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy AI prompt' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const prompt = writeText.mock.calls[0]![0]
    expect(prompt).toBe(AI_PROMPT)
    expect(prompt).toContain('WORDS: ' + PROMPT_PLACEHOLDER)
    expect(prompt).toContain('needsReview')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(await screen.findByRole('status')).toHaveTextContent('AI prompt copied')
  })

  it('warns instead of pretending when the browser refuses', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
    render(<CopyPromptButton />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy AI prompt' }))

    expect(await screen.findByRole('status')).toHaveTextContent('blocked the copy')
    expect(screen.getByRole('button', { name: /Copy AI prompt/ })).toBeInTheDocument()
    Reflect.deleteProperty(document, 'execCommand')
  })

  it('shows the whole prompt for a hand copy', async () => {
    render(<CopyPromptButton />)

    fireEvent.click(screen.getByRole('button', { name: 'Preview prompt' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(PROMPT_PLACEHOLDER)
    expect(dialog).toHaveTextContent('Paste this into any model')

    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(AI_PROMPT))
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()

    // The toast is what a reader sees once the dialog is out of the way.
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(await screen.findByRole('status')).toHaveTextContent('AI prompt copied')
  })
})
