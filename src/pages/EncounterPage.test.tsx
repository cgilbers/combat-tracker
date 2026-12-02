import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Creature, Encounter } from '../domain/types'
import { EncounterPage } from './EncounterPage'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const libraryCreature: Creature = {
  id: 'creature-1',
  source: 'custom',
  name: 'Ash Wyrmling',
  ac: 17,
  hpAverage: 24,
  dexterityModifier: 1,
}

const draftEncounter: Encounter = {
  id: 'encounter-1',
  name: 'Test encounter',
  status: 'draft',
  creatureGroups: [
    { id: 'group-1', creatureId: libraryCreature.id, quantity: 2, initiative: 14 },
  ],
  creatureSnapshots: {
    [libraryCreature.id]: { ...libraryCreature, ac: 13, hpAverage: 10 },
  },
  combatants: [],
  round: 1,
  currentTurnIndex: 0,
}

describe('EncounterPage creature snapshot refresh', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  afterEach(() => {
    act(() => root?.unmount())
    container?.remove()
  })

  it('offers refresh for draft groups with a saved creature', () => {
    const onRefreshCreatureStats = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root.render(
        <EncounterPage
          encounters={[draftEncounter]}
          encounter={draftEncounter}
          selectedEncounterId={draftEncounter.id}
          creatures={[libraryCreature]}
          parties={[]}
          isHydrated
          onCreateDraft={vi.fn()}
          onSelectEncounter={vi.fn()}
          onDeleteEncounter={vi.fn()}
          onDuplicateEncounter={vi.fn()}
          onUpdateEncounter={vi.fn()}
          onAddCreatureGroup={vi.fn()}
          onUpdateCreatureQuantity={vi.fn()}
          onUpdateGroupInitiative={vi.fn()}
          onRollGroupInitiative={vi.fn()}
          onRollAllGroupInitiatives={vi.fn()}
          onRefreshCreatureStats={onRefreshCreatureStats}
          onRemoveGroup={vi.fn()}
          onStartEncounter={vi.fn()}
          onResumeEncounter={vi.fn()}
        />,
      )
    })

    const refreshButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Refresh stats')
    expect(refreshButton).toBeDefined()
    act(() => refreshButton?.click())
    expect(onRefreshCreatureStats).toHaveBeenCalledWith(libraryCreature.id)
  })

  it('does not offer refresh outside drafts or when the library creature is missing', () => {
    const renderEncounter = (encounter: Encounter, creatures: Creature[]) => {
      container = document.createElement('div')
      document.body.append(container)
      root = createRoot(container)
      act(() => {
        root.render(
          <EncounterPage
            encounters={[encounter]}
            encounter={encounter}
            selectedEncounterId={encounter.id}
            creatures={creatures}
            parties={[]}
            isHydrated
            onCreateDraft={vi.fn()}
            onSelectEncounter={vi.fn()}
            onDeleteEncounter={vi.fn()}
            onDuplicateEncounter={vi.fn()}
            onUpdateEncounter={vi.fn()}
            onAddCreatureGroup={vi.fn()}
            onUpdateCreatureQuantity={vi.fn()}
            onUpdateGroupInitiative={vi.fn()}
            onRollGroupInitiative={vi.fn()}
            onRollAllGroupInitiatives={vi.fn()}
            onRefreshCreatureStats={vi.fn()}
            onRemoveGroup={vi.fn()}
            onStartEncounter={vi.fn()}
            onResumeEncounter={vi.fn()}
          />,
        )
      })
    }

    renderEncounter(draftEncounter, [])
    expect(container.textContent).toContain('No saved copy')
    expect(container.textContent).not.toContain('Refresh stats')
    act(() => root?.unmount())
    container.remove()

    renderEncounter({ ...draftEncounter, status: 'paused' }, [libraryCreature])
    expect(container.textContent).not.toContain('Refresh stats')
  })
})
