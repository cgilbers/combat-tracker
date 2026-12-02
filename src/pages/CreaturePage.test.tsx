import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Creature } from '../domain/types'
import { CreaturePage } from './CreaturePage'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('CreaturePage duplicate as custom', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  afterEach(() => {
    act(() => root?.unmount())
    container?.remove()
  })

  it('creates a separate custom creature and preserves the SRD source', async () => {
    const srdCreature: Creature = {
      id: 'srd:clockwork-warden',
      source: 'srd',
      name: 'Clockwork Warden',
      ac: 15,
      hpAverage: 45,
      dexterityModifier: 2,
      abilities: { str: 12, dex: 14, con: 16, int: 8, wis: 10, cha: 6 },
      srdSpells: [{ index: 'shield', name: 'Shield', level: 1 }],
    }
    const onSaveCreature = vi.fn().mockResolvedValue(undefined)
    const onDeleteCreature = vi.fn().mockResolvedValue(undefined)
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    await act(async () => {
      root.render(
        <CreaturePage
          creatures={[srdCreature]}
          onSaveCreature={onSaveCreature}
          onDeleteCreature={onDeleteCreature}
        />,
      )
    })

    const search = container.querySelector<HTMLInputElement>(
      '[aria-label="Select creature to edit or use"]',
    )
    act(() => search?.focus())
    const option = container.querySelector<HTMLButtonElement>('[role="option"]')
    expect(option?.textContent).toContain('Clockwork Warden')
    act(() => option?.click())

    const duplicateButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Duplicate as custom')
    expect(duplicateButton).toBeDefined()
    act(() => duplicateButton?.click())

    expect(container.textContent).toContain('Creating a custom creature')
    expect(onSaveCreature).not.toHaveBeenCalled()

    const nameInput = container.querySelector<HTMLInputElement>(
      '[aria-label="Creature name"]',
    )
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set
    act(() => {
      valueSetter?.call(nameInput, 'Clockwork Warden Variant')
      nameInput?.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const saveButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Save creature')
    await act(async () => saveButton?.click())

    expect(onSaveCreature).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.not.stringMatching('^srd:'),
        source: 'custom',
        name: 'Clockwork Warden Variant',
        ac: 15,
        hpAverage: 45,
        srdSpells: [{ index: 'shield', name: 'Shield', level: 1 }],
      }),
    )
    expect(srdCreature).toMatchObject({
      id: 'srd:clockwork-warden',
      source: 'srd',
      name: 'Clockwork Warden',
    })
  })

  it('does not offer duplication for a custom creature', async () => {
    const customCreature: Creature = {
      id: 'custom:warden',
      source: 'custom',
      name: 'Warden',
      ac: 12,
      hpAverage: 10,
      dexterityModifier: 0,
    }
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    await act(async () => {
      root.render(
        <CreaturePage
          creatures={[customCreature]}
          onSaveCreature={vi.fn().mockResolvedValue(undefined)}
          onDeleteCreature={vi.fn().mockResolvedValue(undefined)}
        />,
      )
    })

    const search = container.querySelector<HTMLInputElement>(
      '[aria-label="Select creature to edit or use"]',
    )
    act(() => search?.focus())
    const option = container.querySelector<HTMLButtonElement>('[role="option"]')
    act(() => option?.click())

    expect(
      [...container.querySelectorAll('button')].some(
        (button) => button.textContent === 'Duplicate as custom',
      ),
    ).toBe(false)
  })
})
