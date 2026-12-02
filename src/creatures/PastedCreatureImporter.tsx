import { useState } from 'react'
import { Button } from '../components/Button'
import { FieldLabel, TextArea } from '../components/FormControls'
import { Panel } from '../components/Panel'
import {
  parsePastedCreature,
  type CreatureFormDraft,
  type PastedCreatureParseResult,
} from './pastedCreatureParser'

type PastedCreatureImporterProps = {
  onUseDraft: (draft: CreatureFormDraft) => void
}

export function PastedCreatureImporter({ onUseDraft }: PastedCreatureImporterProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [text, setText] = useState('')
  const [result, setResult] = useState<PastedCreatureParseResult>()
  const [error, setError] = useState('')

  const parse = () => {
    const parsed = parsePastedCreature(text)
    if (parsed.extractedCount === 0) {
      setResult(undefined)
      setError('No creature details were recognized. Paste the stat block text and try again.')
      return
    }

    setError('')
    setResult(parsed)
  }

  const useDraft = () => {
    if (!result) return
    onUseDraft(result.draft)
    setText('')
    setResult(undefined)
    setIsOpen(false)
  }

  return (
    <section className="mt-4 border-t border-line pt-4" aria-label="Paste creature stat block">
      {!isOpen ? (
        <Button onClick={() => setIsOpen(true)}>Paste a stat block</Button>
      ) : (
        <Panel as="div" variant="builder" className="p-4">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <strong className="font-display text-lg font-medium text-ink">
                Paste a creature stat block
              </strong>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Paste copied text to fill recognizable fields. Review and edit the draft below;
                nothing is saved until you choose Save creature.
              </p>
            </div>
            <Button
              variant="ghost"
              className="shrink-0"
              onClick={() => {
                setIsOpen(false)
                setResult(undefined)
                setError('')
              }}
            >
              Close
            </Button>
          </div>
          <FieldLabel className="mb-3">
            Creature stat block text
            <TextArea
              aria-label="Creature stat block text"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setResult(undefined)
                setError('')
              }}
              placeholder="Paste the creature's stat block here..."
            />
          </FieldLabel>
          <Button disabled={!text.trim()} onClick={parse}>
            Parse stat block
          </Button>
          {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
          {result && (
            <div className="mt-3 border border-line bg-input p-3">
              <p className="text-sm text-ink" role="status">
                Found {result.extractedCount} details. The imported draft will be marked custom.
              </p>
              {result.missingFields.length > 0 && (
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Could not recognize: {result.missingFields.join(', ')}. You can fill these in
                  manually.
                </p>
              )}
              <Button className="mt-3" onClick={useDraft}>Use this draft</Button>
            </div>
          )}
        </Panel>
      )}
    </section>
  )
}
