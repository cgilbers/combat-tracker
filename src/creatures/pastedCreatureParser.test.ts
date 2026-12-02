import { describe, expect, it } from 'vitest'
import { parsePastedCreature } from './pastedCreatureParser'

describe('parsePastedCreature', () => {
  it('extracts common stat block fields and feature sections', () => {
    const result = parsePastedCreature(`Clockwork Warden
Medium construct, neutral
Armor Class 15 (metal plating)
Hit Points 45 (6d8 + 18)
Speed 30 ft.
STR DEX CON INT WIS CHA
12 (+1) 14 (+2) 16 (+3) 8 (-1) 10 (+0) 6 (-2)
Saving Throws Con +5, Wis +2
Skills Perception +2
Senses darkvision 60 ft., passive Perception 12
Languages Common
Challenge 3 (700 XP)
Traits
Guarded Circuit. The warden protects its allies.
Actions
Slam. Melee Weapon Attack: +4 to hit, one target.
Reactions
Deflect. The warden reduces incoming damage.`)

    expect(result.draft).toMatchObject({
      name: 'Clockwork Warden',
      size: 'Medium',
      type: 'construct',
      alignment: 'neutral',
      ac: '15',
      hpAverage: '45',
      hpFormula: '6d8 + 18',
      speed: '30 ft.',
      abilities: {
        str: '12',
        dex: '14',
        con: '16',
        int: '8',
        wis: '10',
        cha: '6',
      },
      savingThrows: 'Con: +5\nWis: +2',
      skills: 'Perception: +2',
      senses: 'darkvision 60 ft., passive Perception 12',
      languages: 'Common',
      challengeRating: '3',
      xp: '700',
      traits: 'Guarded Circuit: The warden protects its allies.',
      actions: 'Slam: Melee Weapon Attack: +4 to hit, one target.',
      reactions: 'Deflect: The warden reduces incoming damage.',
    })
    expect(result.extractedCount).toBeGreaterThan(10)
    expect(result.missingFields).toEqual([])
  })

  it('parses fraction challenge ratings and reports unrecognized required details', () => {
    const result = parsePastedCreature(`Lantern Sprite
Small fey, chaotic good
Armor Class 13
Hit Points 7 (2d6)
Challenge 1/2 (100 XP)`)

    expect(result.draft.challengeRating).toBe('0.5')
    expect(result.draft.xp).toBe('100')
    expect(result.missingFields).toEqual(['all six ability scores'])
  })

  it('returns an empty draft for text without recognizable fields', () => {
    expect(parsePastedCreature('')).toEqual({
      draft: {},
      extractedCount: 0,
      missingFields: ['name', 'AC', 'HP', 'all six ability scores'],
    })
  })
})
