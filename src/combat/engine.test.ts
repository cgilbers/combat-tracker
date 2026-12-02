import { describe, expect, it } from 'vitest'
import {
  adjustBossResource,
  activateEncounter,
  addCreatureGroup,
  completeEncounter,
  createDraftEncounter,
  delayCombatant,
  duplicateEncounter,
  nextTurn,
  pauseEncounter,
  refreshCreatureSnapshot,
  resumeCombatant,
  rollAllCreatureGroupInitiatives,
  rollCreatureGroupInitiative,
  removeCreatureGroup,
  startEncounter,
  updateCreatureGroup,
  updateCreatureHp,
} from './engine'
import type { Creature, Encounter } from '../domain/types'

const creature: Creature = {
  id: 'creature-1',
  source: 'custom',
  name: 'Ash Wyrmling',
  ac: 13,
  hpAverage: 10,
  dexterityModifier: 1,
}

const encounter: Encounter = {
  id: 'encounter-1',
  name: 'Test encounter',
  status: 'draft',
  creatureGroups: [
    { id: 'group-1', creatureId: creature.id, quantity: 1, initiative: 18 },
  ],
  creatureSnapshots: { [creature.id]: creature },
  combatants: [],
  round: 1,
  currentTurnIndex: 0,
}

const party = {
  id: 'party-1',
  name: 'The Lantern Company',
  members: [{ id: 'pc-1', name: 'Mira', notes: 'Wizard' }],
}

const startTestEncounter = (value: Encounter = encounter) =>
  startEncounter(value, party, { 'pc-1': 12 }, () => 'combatant-pc-1')

describe('combat engine', () => {
  it('creates a named draft encounter without run state', () => {
    expect(createDraftEncounter('encounter-new', '  Watchtower  ')).toEqual({
      id: 'encounter-new',
      name: 'Watchtower',
      status: 'draft',
      creatureGroups: [],
      creatureSnapshots: {},
      combatants: [],
      round: 1,
      currentTurnIndex: 0,
    })
  })

  it('adds different creature types as separate groups and snapshots each type', () => {
    const goblin: Creature = {
      id: 'goblin',
      source: 'custom',
      name: 'Goblin',
      ac: 15,
      hpAverage: 7,
      dexterityModifier: 2,
    }
    const ogre: Creature = {
      id: 'ogre',
      source: 'custom',
      name: 'Ogre',
      ac: 11,
      hpAverage: 59,
      dexterityModifier: -1,
    }

    let id = 0
    const createId = () => `combatant-${id++}`
    const emptyEncounter = createDraftEncounter('new-encounter', 'Mixed group')
    const withGoblins = addCreatureGroup(emptyEncounter, goblin, 2, createId)
    const withOgre = addCreatureGroup(withGoblins, ogre, 1, createId)

    expect(withOgre.creatureGroups.map(({ creatureId, quantity }) => ({
      creatureId,
      quantity,
    }))).toEqual([
      { creatureId: 'goblin', quantity: 2 },
      { creatureId: 'ogre', quantity: 1 },
    ])
    expect(withOgre.creatureSnapshots).toEqual({ goblin, ogre })
  })

  it('reuses the encounter snapshot when adding the same creature after library changes', () => {
    const goblin: Creature = {
      id: 'goblin',
      source: 'custom',
      name: 'Goblin',
      ac: 15,
      hpAverage: 7,
      dexterityModifier: 2,
    }

    const first = addCreatureGroup(createDraftEncounter('draft', 'Draft'), goblin, 1, () => 'g1')
    const changedGoblin = { ...goblin, name: 'Goblin Chief', hpAverage: 20 }
    const updated = addCreatureGroup(first, changedGoblin, 2, () => 'g2')

    expect(updated.creatureGroups).toHaveLength(2)
    expect(updated.creatureSnapshots.goblin).toEqual(goblin)
  })

  it('refreshes a draft snapshot from the current library creature without changing its groups', () => {
    const updatedCreature = { ...creature, name: 'Ash Wyrmling Elder', ac: 17, hpAverage: 24 }
    const updated = refreshCreatureSnapshot(encounter, updatedCreature)

    expect(updated.creatureSnapshots[creature.id]).toEqual(updatedCreature)
    expect(updated.creatureSnapshots[creature.id]).not.toBe(updatedCreature)
    expect(updated.creatureGroups).toEqual(encounter.creatureGroups)
    expect(updated.status).toBe('draft')
  })

  it('rejects refreshing a creature snapshot outside its draft encounter', () => {
    const activeEncounter = { ...encounter, status: 'active' as const }

    expect(() => refreshCreatureSnapshot(activeEncounter, creature)).toThrow(
      'Only draft encounters can refresh creature stats.',
    )
    expect(() =>
      refreshCreatureSnapshot(encounter, { ...creature, id: 'not-in-encounter' }),
    ).toThrow('Creature not-in-encounter is not part of this encounter.')
  })

  it('updates and removes creature groups while preserving per-creature quantity rules', () => {
    const withSecondGroup = addCreatureGroup(encounter, creature, 2, () => 'group-2')
    const resized = updateCreatureGroup(withSecondGroup, 'group-2', { quantity: 5 })
    const removed = removeCreatureGroup(resized, 'group-1')

    expect(resized.creatureGroups[1].quantity).toBe(5)
    expect(removed.creatureGroups.map((group) => group.id)).toEqual(['group-2'])
  })

  it('starts combat by creating individual creature combatants and copying PCs', () => {
    const started = startTestEncounter()

    expect(started.combatants.map((combatant) => combatant.name)).toEqual([
      'Ash Wyrmling',
      'Mira',
    ])
    expect(started.currentTurnIndex).toBe(0)
    expect(started.partyId).toBe('party-1')
    expect(started.status).toBe('active')
    expect(started.combatants[1]).toEqual({
      id: 'combatant-pc-1',
      type: 'pc',
      refId: 'pc-1',
      name: 'Mira',
      initiative: 12,
    })
  })

  it('adds reinforcements during combat without moving the active turn or round', () => {
    const started = startTestEncounter()
    const activeCombatantId = started.combatants[started.currentTurnIndex].id
    const goblin: Creature = {
      id: 'goblin',
      source: 'custom',
      name: 'Goblin',
      ac: 15,
      hpAverage: 7,
      dexterityModifier: 2,
    }

    const reinforced = addCreatureGroup(started, goblin, 2, () => 'group-2', 25)

    expect(reinforced.round).toBe(1)
    expect(reinforced.currentTurnIndex).toBeGreaterThanOrEqual(0)
    expect(reinforced.combatants[reinforced.currentTurnIndex].id).toBe(activeCombatantId)
    expect(reinforced.combatants.map((combatant) => combatant.name)).toEqual([
      'Goblin 1',
      'Goblin 2',
      'Ash Wyrmling',
      'Mira',
    ])
  })

  it('initializes missing resource state when resuming an older encounter', () => {
    const boss = {
      ...creature,
      bossResources: { legendaryActions: 2, hasLairActions: true },
    }
    const started = startEncounter(
      { ...encounter, creatureSnapshots: { [boss.id]: boss } },
      party,
      { 'pc-1': 12 },
      (() => {
        let id = 0
        return () => `legacy-${id++}`
      })(),
    )
    const previousEncounter = {
      ...started,
      status: 'paused' as const,
      combatants: started.combatants.map((combatant) => ({
        ...combatant,
        bossResourcesState: undefined,
      })),
    }
    const resumed = activateEncounter([previousEncounter], previousEncounter.id)[0]
    const resumedBoss = resumed.combatants.find(
      (combatant) => combatant.type === 'creature',
    )

    expect(resumedBoss?.bossResourcesState).toEqual({
      legendaryActions: { max: 2, used: 0 },
    })
  })

  it('gives each creature group a shared initiative and individual HP', () => {
    const firstGroup = { ...encounter, creatureGroups: [{ ...encounter.creatureGroups[0], quantity: 2 }] }
    const secondGroup = addCreatureGroup(firstGroup, creature, 1, () => 'group-2')
    const withInitiative = updateCreatureGroup(
      updateCreatureGroup(secondGroup, 'group-1', { initiative: 16 }),
      'group-2',
      { initiative: 9 },
    )
    const started = startEncounter(
      withInitiative,
      party,
      { 'pc-1': 12 },
      (() => {
        let id = 0
        return () => `run-${id++}`
      })(),
    )
    const creatureCombatants = started.combatants.filter(
      (combatant) => combatant.type === 'creature',
    )
    const damaged = updateCreatureHp(started, creatureCombatants[0].id, -5)

    expect(creatureCombatants.map((combatant) => combatant.initiative)).toEqual([
      16,
      16,
      9,
    ])
    expect(new Set(creatureCombatants.map((combatant) => combatant.groupId)).size).toBe(2)
    expect(damaged.combatants.filter((combatant) => combatant.type === 'creature').map(
      (combatant) => combatant.currentHp,
    )).toEqual([5, 10, 10])
  })

  it('initializes independent encounter resource counters without changing creature definitions', () => {
    const boss = {
      ...creature,
      bossResources: {
        spellSlots: { 1: 2, 3: 1 },
        legendaryActions: 3,
        legendaryResistances: 2,
      },
      lairActions: [{ name: 'Lair action', description: 'A sample lair action.' }],
    }
    const group = { ...encounter.creatureGroups[0], quantity: 2 }
    const started = startEncounter(
      { ...encounter, creatureGroups: [group], creatureSnapshots: { [boss.id]: boss } },
      party,
      { 'pc-1': 12 },
      (() => {
        let id = 0
        return () => `boss-${id++}`
      })(),
    )
    const bosses = started.combatants.filter(
      (combatant) => combatant.type === 'creature',
    )
    const spent = adjustBossResource(
      started,
      bosses[0].id,
      'spellSlots',
      'spend',
      1,
    )

    expect(bosses.map((combatant) => combatant.bossResourcesState)).toEqual([
      {
        spellSlots: { 1: { max: 2, used: 0 }, 3: { max: 1, used: 0 } },
        legendaryActions: { max: 3, used: 0 },
        legendaryResistances: { max: 2, used: 0 },
      },
      {
        spellSlots: { 1: { max: 2, used: 0 }, 3: { max: 1, used: 0 } },
        legendaryActions: { max: 3, used: 0 },
        legendaryResistances: { max: 2, used: 0 },
      },
    ])
    expect(bosses[0].bossResourcesState).not.toHaveProperty('lairActions')
    expect(spent.combatants.find((combatant) => combatant.id === bosses[0].id)
      ?.bossResourcesState?.spellSlots?.[1].used).toBe(1)
    expect(spent.combatants.find((combatant) => combatant.id === bosses[1].id)
      ?.bossResourcesState?.spellSlots?.[1].used).toBe(0)
    expect(boss.bossResources?.spellSlots).toEqual({ 1: 2, 3: 1 })
  })

  it('spends and restores all tracked resources within their defined bounds', () => {
    const boss = {
      ...creature,
      bossResources: {
        spellSlots: { 1: 1 },
        legendaryActions: 1,
        legendaryResistances: 1,
        hasLairActions: true,
      },
    }
    const started = startEncounter(
      { ...encounter, creatureSnapshots: { [boss.id]: boss } },
      party,
      { 'pc-1': 12 },
      (() => {
        let id = 0
        return () => `boss-${id++}`
      })(),
    )
    const bossCombatant = started.combatants.find(
      (combatant) => combatant.type === 'creature',
    )!
    const spendAll = (value: Encounter) =>
      ([
        ['spellSlots', 1],
        ['legendaryActions', undefined],
        ['legendaryResistances', undefined],
      ] as const).reduce(
        (updated, [resource, level]) =>
          adjustBossResource(updated, bossCombatant.id, resource, 'spend', level),
        value,
      )
    const spent = spendAll(started)
    const spentAgain = spendAll(spent)
    const restored = ([
      ['spellSlots', 1],
      ['legendaryActions', undefined],
      ['legendaryResistances', undefined],
    ] as const).reduce(
      (updated, [resource, level]) =>
        adjustBossResource(updated, bossCombatant.id, resource, 'restore', level),
      spentAgain,
    )
    const restoredAgain = ([
      ['spellSlots', 1],
      ['legendaryActions', undefined],
      ['legendaryResistances', undefined],
    ] as const).reduce(
      (updated, [resource, level]) =>
        adjustBossResource(updated, bossCombatant.id, resource, 'restore', level),
      restored,
    )
    const state = restoredAgain.combatants.find(
      (combatant) => combatant.id === bossCombatant.id,
    )?.bossResourcesState

    expect(spentAgain.combatants.find((combatant) => combatant.id === bossCombatant.id)
      ?.bossResourcesState).toMatchObject({
      spellSlots: { 1: { used: 1 } },
      legendaryActions: { used: 1 },
      legendaryResistances: { used: 1 },
    })
    expect(state).toMatchObject({
      spellSlots: { 1: { used: 0 } },
      legendaryActions: { used: 0 },
      legendaryResistances: { used: 0 },
    })
  })

  it('resets legendary actions at the creature turn, not at round rollover', () => {
    const boss = {
      ...creature,
      bossResources: {
        spellSlots: { 1: 2 },
        legendaryActions: 2,
        legendaryResistances: 2,
        hasLairActions: true,
      },
    }
    const started = startEncounter(
      {
        ...encounter,
        creatureGroups: [{ ...encounter.creatureGroups[0], initiative: 18 }],
        creatureSnapshots: { [boss.id]: boss },
      },
      {
        ...party,
        members: [
          ...party.members,
          { id: 'pc-2', name: 'Tarin', notes: 'Fighter' },
        ],
      },
      { 'pc-1': 25, 'pc-2': 12 },
      (() => {
        let id = 0
        return () => `boss-${id++}`
      })(),
    )
    const bossCombatant = started.combatants.find(
      (combatant) => combatant.type === 'creature',
    )!
    const spentBeforeCreatureTurn = ([
      ['spellSlots', 1],
      ['legendaryActions', undefined],
      ['legendaryResistances', undefined],
    ] as const).reduce(
      (updated, [resource, level]) =>
        adjustBossResource(updated, bossCombatant.id, resource, 'spend', level),
      started,
    )
    const creatureTurn = nextTurn(spentBeforeCreatureTurn)
    const stateAtCreatureTurn = creatureTurn.combatants.find(
      (combatant) => combatant.id === bossCombatant.id,
    )?.bossResourcesState
    const spentDuringCreatureTurn = adjustBossResource(
      creatureTurn,
      bossCombatant.id,
      'legendaryActions',
      'spend',
    )
    const nextPlayerTurn = nextTurn(spentDuringCreatureTurn)
    const nextRound = nextTurn(nextPlayerTurn)
    const stateAfterRoundWrap = nextRound.combatants.find(
      (combatant) => combatant.id === bossCombatant.id,
    )?.bossResourcesState
    const nextCreatureTurn = nextTurn(nextRound)
    const stateAtNextCreatureTurn = nextCreatureTurn.combatants.find(
      (combatant) => combatant.id === bossCombatant.id,
    )?.bossResourcesState

    expect(creatureTurn.combatants[creatureTurn.currentTurnIndex].id).toBe(
      bossCombatant.id,
    )
    expect(stateAtCreatureTurn).toMatchObject({
      legendaryActions: { used: 0 },
    })
    expect(nextRound.round).toBe(2)
    expect(stateAfterRoundWrap).toMatchObject({
      spellSlots: { 1: { used: 1 } },
      legendaryActions: { used: 1 },
      legendaryResistances: { used: 1 },
    })
    expect(nextCreatureTurn.combatants[nextCreatureTurn.currentTurnIndex].id).toBe(
      bossCombatant.id,
    )
    expect(stateAtNextCreatureTurn).toMatchObject({
      legendaryActions: { used: 0 },
      spellSlots: { 1: { used: 1 } },
      legendaryResistances: { used: 1 },
    })
  })

  it('resets legendary actions when a delayed creature resumes its turn', () => {
    const boss = {
      ...creature,
      bossResources: {
        spellSlots: { 1: 2 },
        legendaryActions: 2,
        legendaryResistances: 2,
        hasLairActions: true,
      },
    }
    let id = 0
    const started = startEncounter(
      {
        ...encounter,
        creatureGroups: [{ ...encounter.creatureGroups[0], initiative: 10 }],
        creatureSnapshots: { [boss.id]: boss },
      },
      party,
      { 'pc-1': 12 },
      () => `delayed-boss-${id++}`,
    )
    const bossCombatant = started.combatants.find(
      (combatant) => combatant.type === 'creature',
    )!
    const bossTurn = nextTurn(started)
    const spent = ([
      ['spellSlots', 1],
      ['legendaryActions', undefined],
      ['legendaryResistances', undefined],
    ] as const).reduce(
      (updated, [resource, level]) =>
        adjustBossResource(updated, bossCombatant.id, resource, 'spend', level),
      bossTurn,
    )
    const delayed = delayCombatant(spent, bossCombatant.id)
    const state = delayed.delayedCombatants?.[0].bossResourcesState

    expect(delayed.round).toBe(2)
    expect(state).toMatchObject({
      spellSlots: { 1: { used: 1 } },
      legendaryActions: { used: 1 },
      legendaryResistances: { used: 1 },
    })
    const resumed = resumeCombatant(delayed, bossCombatant.id)
    expect(resumed.combatants[resumed.currentTurnIndex].id).toBe(bossCombatant.id)
    expect(
      resumed.combatants[resumed.currentTurnIndex].bossResourcesState,
    ).toMatchObject({
      spellSlots: { 1: { used: 1 } },
      legendaryActions: { used: 0 },
      legendaryResistances: { used: 1 },
    })
  })

  it('rolls one d20 plus Dexterity for each group and shares that result with its members', () => {
    const group = { ...encounter.creatureGroups[0], quantity: 3, initiative: null }
    const draft = { ...encounter, creatureGroups: [group] }
    let rolls = 0
    const rolled = rollCreatureGroupInitiative(draft, group.id, () => {
      rolls += 1
      return 16
    })
    let id = 0
    const started = startEncounter(rolled, party, { 'pc-1': 12 }, () => `combatant-${id++}`)

    expect(rolls).toBe(1)
    expect(rolled.creatureGroups[0].initiative).toBe(17)
    expect(
      started.combatants
        .filter((combatant) => combatant.type === 'creature')
        .map((combatant) => combatant.initiative),
    ).toEqual([17, 17, 17])
  })

  it('rolls each group once when rolling all creature groups', () => {
    const withSecondGroup = addCreatureGroup(encounter, creature, 2, () => 'group-2')
    let roll = 0
    const rolled = rollAllCreatureGroupInitiatives(withSecondGroup, () => [20, 1][roll++])

    expect(roll).toBe(2)
    expect(rolled.creatureGroups.map((group) => group.initiative)).toEqual([21, 2])
  })

  it('rejects invalid d20 results', () => {
    expect(() =>
      rollCreatureGroupInitiative(encounter, 'group-1', () => 21),
    ).toThrow('A d20 roll must be an integer from 1 to 20.')
  })

  it('orders tied PCs before creatures and preserves roster order within each type', () => {
    const tiedGroup = { ...encounter.creatureGroups[0], quantity: 2, initiative: 12 }
    const tiedParty = {
      ...party,
      members: [
        ...party.members,
        { id: 'pc-2', name: 'Tarin' },
      ],
    }
    const started = startEncounter(
      { ...encounter, creatureGroups: [tiedGroup] },
      tiedParty,
      { 'pc-1': 12, 'pc-2': 12 },
      (() => {
        let id = 0
        return () => `tied-${id++}`
      })(),
    )

    expect(started.combatants.map((combatant) => combatant.name)).toEqual([
      'Mira',
      'Tarin',
      'Ash Wyrmling 1',
      'Ash Wyrmling 2',
    ])
  })

  it('does not add combatants to a draft before it starts', () => {
    expect(encounter.combatants).toHaveLength(0)
    expect(encounter.partyId).toBeUndefined()
  })

  it('rejects starting when a PC has no initiative', () => {
    expect(() =>
      startEncounter(encounter, party, {}, () => 'combatant-pc-1'),
    ).toThrow('Initiative is required for Mira.')
  })

  it('rejects starting without a PC party member', () => {
    expect(() =>
      startEncounter(encounter, { ...party, members: [] }, {}, () => 'unused'),
    ).toThrow('Choose a party with at least one player character before starting.')
  })

  it('advances turns and increments the round after wrapping', () => {
    const started = startTestEncounter()
    const next = nextTurn(started)
    const wrapped = nextTurn(next)

    expect(next.combatants[next.currentTurnIndex].name).toBe('Mira')
    expect(wrapped.round).toBe(2)
    expect(wrapped.currentTurnIndex).toBe(0)
  })

  it('skips defeated combatants and rolls the round over after the last ready combatant', () => {
    const group = { ...encounter.creatureGroups[0], quantity: 2 }
    let id = 0
    const started = startEncounter(
      { ...encounter, creatureGroups: [group] },
      party,
      { 'pc-1': 12 },
      () => `combatant-${id++}`,
    )
    const secondCreature = started.combatants.find(
      (combatant) => combatant.name.endsWith('2'),
    )
    const withDefeatedCreature = updateCreatureHp(started, secondCreature!.id, -10)

    const next = nextTurn(withDefeatedCreature)
    const wrapped = nextTurn(next)

    expect(next.combatants[next.currentTurnIndex].name).toBe('Mira')
    expect(wrapped.combatants[wrapped.currentTurnIndex].name).toBe('Ash Wyrmling 1')
    expect(wrapped.round).toBe(2)
  })

  it('clamps creature HP and marks a creature defeated at zero', () => {
    const started = startTestEncounter()
    const creatureId = started.combatants.find((combatant) => combatant.type === 'creature')!.id
    const damaged = updateCreatureHp(started, creatureId, -17)
    const healed = updateCreatureHp(damaged, creatureId, 99)

    const damagedCreature = damaged.combatants.find((combatant) => combatant.id === creatureId)
    const healedCreature = healed.combatants.find((combatant) => combatant.id === creatureId)
    expect(damagedCreature?.currentHp).toBe(0)
    expect(damagedCreature?.isDefeated).toBe(true)
    expect(healedCreature?.currentHp).toBe(10)
    expect(healedCreature?.isDefeated).toBe(false)
  })

  it('does not add HP or AC to PC combatants', () => {
    const started = startTestEncounter()
    const updated = updateCreatureHp(started, 'combatant-pc-1', -4)
    const updatedPc = updated.combatants.find((combatant) => combatant.type === 'pc')

    expect(updatedPc).toEqual({
      id: 'combatant-pc-1',
      type: 'pc',
      refId: 'pc-1',
      name: 'Mira',
      initiative: 12,
    })
    expect(updatedPc).not.toHaveProperty('currentHp')
    expect(updatedPc).not.toHaveProperty('ac')
  })

  it('delays the current player turn and removes it from the active turn order', () => {
    const started = startEncounter(
      {
        ...encounter,
        creatureGroups: [{ ...encounter.creatureGroups[0], initiative: 10 }],
      },
      party,
      { 'pc-1': 12 },
      (() => {
        let id = 0
        return () => `combatant-${id++}`
      })(),
    )
    const delayed = delayCombatant(started, started.combatants[0].id)

    expect(started.combatants[0].name).toBe('Mira')
    expect(delayed.combatants.map((combatant) => combatant.name)).toEqual(['Ash Wyrmling'])
    expect(delayed.delayedCombatants?.[0]).toMatchObject({
      name: 'Mira',
      initiative: null,
      originalInitiative: 12,
    })
    expect(delayed.currentTurnIndex).toBe(0)
  })

  it('allows the last active player to delay and resume when no combatants remain', () => {
    let id = 0
    const started = startEncounter(
      encounter,
      party,
      { 'pc-1': 12 },
      () => `last-turn-${id++}`,
    )
    const creatureId = started.combatants.find(
      (combatant) => combatant.type === 'creature',
    )!.id
    const defeatedEncounter = updateCreatureHp(started, creatureId, -10)
    const playerTurn = nextTurn(defeatedEncounter)
    const player = playerTurn.combatants[playerTurn.currentTurnIndex]
    const delayed = delayCombatant(playerTurn, player.id)

    expect(delayed.round).toBe(playerTurn.round + 1)
    expect(delayed.combatants).toHaveLength(1)
    expect(delayed.combatants[0].isDefeated).toBe(true)
    expect(delayed.delayedCombatants?.map((combatant) => combatant.id)).toEqual([
      player.id,
    ])

    const resumed = resumeCombatant(delayed, player.id)
    expect(resumed.combatants[resumed.currentTurnIndex].id).toBe(player.id)
    expect(resumed.delayedCombatants).toEqual([])
  })

  it('resumes a delayed combatant after any selected combatant and rejects missing positions', () => {
    const started = nextTurn(startEncounter(
      { ...encounter, creatureGroups: [{ ...encounter.creatureGroups[0], quantity: 1, initiative: 18 }] },
      {
        ...party,
        members: [
          { id: 'pc-1', name: 'Mira', notes: 'Wizard' },
          { id: 'pc-2', name: 'Tarin', notes: 'Fighter' },
        ],
      },
      { 'pc-1': 12, 'pc-2': 25 },
      (() => {
        let id = 0
        return () => `combatant-${id++}`
      })(),
    ))
    const creature = started.combatants.find((combatant) => combatant.type === 'creature')!
    const tarin = started.combatants.find((combatant) => combatant.name === 'Tarin')!
    const delayed = delayCombatant(started, creature.id)

    expect(() => resumeCombatant(delayed, delayed.delayedCombatants![0].id, 'missing-combatant')).toThrow(
      'Combatant missing-combatant was not found.',
    )

    const resumed = resumeCombatant(delayed, delayed.delayedCombatants![0].id, tarin.id)
    expect(resumed.combatants.map((combatant) => combatant.name)).toEqual([
      'Tarin',
      'Ash Wyrmling',
      'Mira',
    ])
  })

  it('keeps a delayed player pending across a round and allows them to resume in the next round', () => {
    const started = nextTurn(startEncounter(
      { ...encounter, creatureGroups: [{ ...encounter.creatureGroups[0], quantity: 1, initiative: 10 }] },
      {
        ...party,
        members: [
          { id: 'pc-1', name: 'Mira', notes: 'Wizard' },
          { id: 'pc-2', name: 'Tarin', notes: 'Fighter' },
        ],
      },
      { 'pc-1': 18, 'pc-2': 25 },
      (() => {
        let id = 0
        return () => `combatant-${id++}`
      })(),
    ))
    const mira = started.combatants.find((combatant) => combatant.name === 'Mira')!
    const delayed = delayCombatant(started, mira.id)
    const wrapped = nextTurn(delayed)

    expect(wrapped.round).toBe(2)
    expect(wrapped.delayedCombatants?.[0]).toMatchObject({
      id: mira.id,
      originalInitiative: 18,
      delayRound: undefined,
    })
    expect(wrapped.combatants.map((combatant) => combatant.initiative)).toEqual([25, 10])

    const tarin = wrapped.combatants.find((combatant) => combatant.name === 'Tarin')!
    const resumed = resumeCombatant(wrapped, mira.id, tarin.id)
    expect(resumed.combatants.map((combatant) => combatant.name)).toEqual([
      'Tarin',
      'Mira',
      'Ash Wyrmling',
    ])
    expect(resumed.combatants[1]).toMatchObject({
      initiative: 25,
      originalInitiative: undefined,
      delayRound: 2,
    })
    expect(resumed.delayedCombatants).toEqual([])
    const delayedAgain = delayCombatant(nextTurn(resumed), mira.id)
    expect(delayedAgain.delayedCombatants?.map((combatant) => combatant.id)).toEqual([
      mira.id,
    ])
  })

  it('lets a delayed player resume after a combatant who already acted this round', () => {
    const threePlayerParty = {
      ...party,
      members: [
        { id: 'pc-1', name: 'Player 1' },
        { id: 'pc-2', name: 'Player 2' },
        { id: 'pc-3', name: 'Player 3' },
      ],
    }
    let id = 0
    const started = startEncounter(
      { ...encounter, creatureGroups: [{ ...encounter.creatureGroups[0], initiative: 1 }] },
      threePlayerParty,
      { 'pc-1': 21, 'pc-2': 15, 'pc-3': 10 },
      () => `round-test-${id++}`,
    )
    const withCreatureDefeated = {
      ...started,
      combatants: started.combatants.map((combatant) =>
        combatant.type === 'creature' ? { ...combatant, isDefeated: true } : combatant,
      ),
    }
    const player1 = started.combatants.find((combatant) => combatant.name === 'Player 1')!
    const player2 = started.combatants.find((combatant) => combatant.name === 'Player 2')!
    const player3 = started.combatants.find((combatant) => combatant.name === 'Player 3')!
    const afterPlayer1 = nextTurn(withCreatureDefeated)
    const afterPlayer2 = nextTurn(afterPlayer1)
    const delayedPlayer3 = delayCombatant(afterPlayer2, player3.id)

    expect(delayedPlayer3.round).toBe(2)
    expect(delayedPlayer3.combatants[delayedPlayer3.currentTurnIndex].id).toBe(player1.id)

    const afterPlayer1NextRound = nextTurn(delayedPlayer3)
    expect(afterPlayer1NextRound.combatants[afterPlayer1NextRound.currentTurnIndex].id).toBe(
      player2.id,
    )

    const resumedPlayer3 = resumeCombatant(afterPlayer1NextRound, player3.id)

    expect(resumedPlayer3.combatants.map((combatant) => combatant.name)).toEqual([
      'Player 1',
      'Player 3',
      'Player 2',
      'Ash Wyrmling',
    ])
    expect(resumedPlayer3.combatants[resumedPlayer3.currentTurnIndex].id).toBe(player3.id)
    expect(resumedPlayer3.combatants[1]).toMatchObject({
      initiative: 21,
      originalInitiative: undefined,
    })
    const afterPlayer3 = nextTurn(resumedPlayer3)
    expect(afterPlayer3.combatants[afterPlayer3.currentTurnIndex].id).toBe(player2.id)
  })

  it('pauses and resumes encounters while allowing only one active run', () => {
    const first = startTestEncounter()
    const second = startEncounter(
      { ...encounter, id: 'encounter-2' },
      party,
      { 'pc-1': 11 },
      () => 'second-combatant',
    )
    const pausedFirst = pauseEncounter(first)
    const activeEncounters = activateEncounter([pausedFirst, second], first.id)

    expect(activeEncounters.map((item) => item.status)).toEqual(['active', 'paused'])
  })

  it('completes and duplicates an encounter without carrying run state', () => {
    const completed = completeEncounter(startTestEncounter())
    let id = 0
    const duplicate = duplicateEncounter(completed, () => `duplicate-${id++}`)

    expect(completed.status).toBe('complete')
    expect(duplicate).toMatchObject({
      status: 'draft',
      partyId: undefined,
      combatants: [],
      round: 1,
      currentTurnIndex: 0,
    })
    expect(duplicate.creatureSnapshots).toEqual(completed.creatureSnapshots)
    expect(duplicate.creatureGroups[0]).toMatchObject({
      creatureId: creature.id,
      quantity: 1,
      initiative: null,
    })
  })
})