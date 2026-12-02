import type { AbilityScores } from '../domain/types'
import type { CreatureForm } from '../pages/creatureFormTypes'

export type CreatureFormDraft = Omit<Partial<CreatureForm>, 'abilities'> & {
  abilities?: Partial<Record<keyof AbilityScores, string>>
}

export type PastedCreatureParseResult = {
  draft: CreatureFormDraft
  extractedCount: number
  missingFields: string[]
}

const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const abilityLabels = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const
const nextStatLabels =
  /^(?:Saving Throws|Skills|Damage Vulnerabilities|Damage Resistances|Damage Immunities|Condition Immunities|Senses|Languages|Challenge|Proficiency Bonus)\b/im
const sectionHeaders = [
  'Traits',
  'Actions',
  'Reactions',
  'Legendary Actions',
  'Lair Actions',
  'Spellcasting',
]

function findHeader(lines: string[], header: string): number {
  return lines.findIndex((line) => line.trim().toLowerCase() === header.toLowerCase())
}

function sectionLines(lines: string[], header: string): string[] {
  const start = findHeader(lines, header)
  if (start < 0) return []

  const end = lines.findIndex(
    (line, index) =>
      index > start &&
      sectionHeaders.some((candidate) => line.trim().toLowerCase() === candidate.toLowerCase()),
  )
  return lines.slice(start + 1, end < 0 ? undefined : end)
}

function formatNamedEntries(lines: string[]): string {
  const entries: Array<{ name: string; description: string }> = []
  const ignoredSentenceStarts = /^(?:the|a|an|it|when|while|if|on|as|at|each|once)\b/i

  for (const line of lines.map((item) => item.trim()).filter(Boolean)) {
    const entry = line.match(/^([A-Z][A-Za-z0-9'’ -]{1,59})\.\s*(.*)$/)
    if (entry && !ignoredSentenceStarts.test(entry[1])) {
      entries.push({ name: entry[1], description: entry[2] })
    } else if (entries.length) {
      entries[entries.length - 1]!.description += ` ${line}`
    }
  }

  return entries
    .map(({ name, description }) => `${name}: ${description}`.trim())
    .join('\n')
}

function valueForLabel(lines: string[], label: string): string {
  const index = lines.findIndex((line) => new RegExp(`^${label}\\b`, 'i').test(line.trim()))
  if (index < 0) return ''

  const value = lines[index]!.trim().replace(new RegExp(`^${label}\\s*:?\\s*`, 'i'), '')
  return value || lines[index + 1]?.trim() || ''
}

function parseAbilities(text: string): Partial<Record<keyof AbilityScores, string>> {
  const scores: Partial<Record<keyof AbilityScores, string>> = {}
  const abilityHeader = /\bSTR\s+DEX\s+CON\s+INT\s+WIS\s+CHA\b/i.exec(text)

  if (abilityHeader) {
    const tail = text.slice(abilityHeader.index + abilityHeader[0].length)
    const statBlockEnd = nextStatLabels.exec(tail)?.index
    const scoreText = statBlockEnd === undefined ? tail : tail.slice(0, statBlockEnd)
    const values = [...scoreText.matchAll(/\b(\d{1,2})\s*\([+-]\d+\)/g)]
      .slice(0, abilityKeys.length)
      .map((match) => match[1])

    if (values.length === abilityKeys.length) {
      abilityKeys.forEach((key, index) => {
        scores[key] = values[index]!
      })
      return scores
    }
  }

  abilityLabels.forEach((label, index) => {
    const match = new RegExp(`\\b${label}\\s+(\\d{1,2})\\s*(?:\\([+-]?\\d+\\))?`, 'i').exec(text)
    if (match) scores[abilityKeys[index]!] = match[1]
  })

  return scores
}

function numberString(value: string | undefined): string | undefined {
  if (!value) return undefined
  const number = Number(value.replaceAll(',', ''))
  return Number.isFinite(number) ? String(number) : undefined
}

function challengeRating(value: string): string | undefined {
  const fraction = value.match(/^(\d+)\/(\d+)$/)
  if (fraction) return String(Number(fraction[1]) / Number(fraction[2]))
  return numberString(value)
}

export function parsePastedCreature(text: string): PastedCreatureParseResult {
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  const nonEmptyLines = lines.filter(Boolean)
  const draft: CreatureFormDraft = {}
  const name = nonEmptyLines[0]
  if (name) draft.name = name

  const typeLine = nonEmptyLines.find((line) =>
    /^(Tiny|Small|Medium|Large|Huge|Gargantuan)\b/i.test(line),
  )
  const typeMatch = typeLine?.match(
    /^(Tiny|Small|Medium|Large|Huge|Gargantuan)\s+(.+?)(?:,\s*(.+))?$/i,
  )
  if (typeMatch) {
    draft.size = typeMatch[1]
    draft.type = typeMatch[2]
    if (typeMatch[3]) draft.alignment = typeMatch[3]
  }

  const armorClass = /(?:Armor Class|AC)\s*:?\s*(\d+)/i.exec(text)
  if (armorClass) draft.ac = armorClass[1]

  const hitPoints = /(?:Hit Points|HP)\s*:?\s*(\d+)(?:\s*\(([^)\r\n]+)\))?/i.exec(text)
  if (hitPoints) {
    draft.hpAverage = hitPoints[1]
    if (hitPoints[2]) draft.hpFormula = hitPoints[2]
  }

  const speed = valueForLabel(lines, 'Speed')
  if (speed) draft.speed = speed

  const abilities = parseAbilities(text)
  if (Object.keys(abilities).length) draft.abilities = abilities

  for (const label of ['Saving Throws', 'Skills'] as const) {
    const value = valueForLabel(lines, label)
    if (value) {
      const entries = [...value.matchAll(/([A-Za-z][A-Za-z ]*?)\s+([+-]?\d+)\b/g)]
        .map((match) => `${match[1]!.trim()}: ${match[2]}`)
        .join('\n')
      if (entries) draft[label === 'Saving Throws' ? 'savingThrows' : 'skills'] = entries
    }
  }

  const senses = valueForLabel(lines, 'Senses')
  if (senses) draft.senses = senses

  const languages = valueForLabel(lines, 'Languages')
  if (languages) draft.languages = languages

  const challengeLine = valueForLabel(lines, 'Challenge')
  const challenge = challengeLine.match(/^(\d+(?:\/\d+)?)/)
  if (challenge) {
    const parsedChallenge = challengeRating(challenge[1]!)
    if (parsedChallenge !== undefined) draft.challengeRating = parsedChallenge
    const xp = challengeLine.match(/\(([\d,]+)\s+XP\)/i)
    const parsedXp = numberString(xp?.[1])
    if (parsedXp !== undefined) draft.xp = parsedXp
  }

  const traitsHeader = findHeader(lines, 'Traits')
  const challengeIndex = lines.findIndex((line) => /^Challenge\b/i.test(line))
  const traitsStart = traitsHeader >= 0 ? traitsHeader : challengeIndex
  if (traitsStart >= 0) {
    const end = lines.findIndex(
      (line, index) =>
        index > traitsStart &&
        ['Actions', 'Reactions', 'Legendary Actions', 'Lair Actions', 'Spellcasting'].some(
          (header) => line.toLowerCase() === header.toLowerCase(),
        ),
    )
    const traitLines = lines.slice(traitsStart + 1, end < 0 ? undefined : end)
    const traits = formatNamedEntries(traitLines)
    if (traits) draft.traits = traits
  }

  const actions = formatNamedEntries(sectionLines(lines, 'Actions'))
  if (actions) draft.actions = actions
  const reactions = formatNamedEntries(sectionLines(lines, 'Reactions'))
  if (reactions) draft.reactions = reactions
  const legendaryActions = formatNamedEntries(sectionLines(lines, 'Legendary Actions'))
  if (legendaryActions) draft.legendaryActions = legendaryActions
  const lairActions = formatNamedEntries(sectionLines(lines, 'Lair Actions'))
  if (lairActions) draft.lairActions = lairActions
  const spellcasting = sectionLines(lines, 'Spellcasting').join('\n').trim()
  if (spellcasting) draft.spellcasting = spellcasting

  const missingFields = [
    !draft.name && 'name',
    !draft.ac && 'AC',
    !draft.hpAverage && 'HP',
    Object.keys(abilities).length < abilityKeys.length && 'all six ability scores',
  ].filter((field): field is string => Boolean(field))

  return {
    draft,
    extractedCount:
      Object.keys(draft).length -
      (draft.abilities ? 1 : 0) +
      Object.keys(draft.abilities ?? {}).length,
    missingFields,
  }
}
