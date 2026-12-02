import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PastedCreatureImporter } from './PastedCreatureImporter'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('PastedCreatureImporter', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  afterEach(() => {
    act(() => root?.unmount())
    container?.remove()
  })

  it('only uses the parsed draft after review is confirmed', () => {
    const onUseDraft = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root.render(<PastedCreatureImporter onUseDraft={onUseDraft} />)
    })

    const openButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Paste a stat block')
    act(() => openButton?.click())

    const textarea = container.querySelector('textarea')
    expect(textarea).not.toBeNull()
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )?.set
    act(() => {
      valueSetter?.call(textarea, 'Clockwork Warden\nArmor Class 15\nHit Points 45')
      textarea?.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const parseButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Parse stat block')
    act(() => parseButton?.click())

    expect(onUseDraft).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Found 3 details.')

    const useButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Use this draft')
    act(() => useButton?.click())

    expect(onUseDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Clockwork Warden',
        ac: '15',
        hpAverage: '45',
      }),
    )
  })
})
