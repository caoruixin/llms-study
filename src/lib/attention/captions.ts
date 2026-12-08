// Per-mechanism stage captions for the Lab, and which stages are empty for a mechanism. Pure.
// The text lives in src/data/attentionCaptions.ts; this module is the lookup the views and the playback use.
import type { MechanismId } from '../../data/architectureTypes'
import { CAPTION_BASES, CAPTION_FAMILY, DIAGRAM_HINTS, EMPTY_STAGES, captionsOf, type CaptionFamily } from '../../data/attentionCaptions'
import { TERMS } from '../../data/architectureTerms'
import { PHASES, RECURRENT_STAGES, STAGES, isRecurrent } from './engine'

export interface StageCaption {
  mechanism: MechanismId
  family: CaptionFamily
  stage: number
  /** English stage label: "Score", "Predict", … */
  title: string
  /** Chinese explanation of what this mechanism does at this stage. */
  text: string
  /** Where to look in the 2D diagram. */
  hint: string
  /** The mechanism has nothing to do here; `text` says why. */
  empty: boolean
  /** "Nothing to do here for GQA · 这一步对它是空的" when `empty`, otherwise an empty string. */
  emptyNote: string
}

const inRange = (stage: number) => Number.isInteger(stage) && stage >= 0 && stage < PHASES

/** The stage names a mechanism uses: the recurrent ones have their own. */
export function stageNames(id: MechanismId): readonly string[] {
  return isRecurrent(id) ? RECURRENT_STAGES : STAGES
}

/** True when `id` has nothing to do at `stage`: no operation path and no highlighted node in any frame of it. */
export function stageIsEmpty(id: MechanismId, stage: number): boolean {
  return inRange(stage) && EMPTY_STAGES[id].includes(stage)
}

export const emptyStageNote = (id: MechanismId): string => `Nothing to do here for ${TERMS[id].short} · 这一步对它是空的`

const variantOf = (id: MechanismId) => (id === 'csa2' ? 'structural' : isRecurrent(id) ? 'recurrent' : 'attention')

export function captionFor(id: MechanismId, stage: number): StageCaption {
  const at = inRange(stage) ? stage : 0
  const empty = stageIsEmpty(id, at)
  return {
    mechanism: id,
    family: CAPTION_FAMILY[id],
    stage: at,
    title: stageNames(id)[at],
    text: captionsOf(id)[at],
    hint: empty ? '' : DIAGRAM_HINTS[variantOf(id)][at],
    empty,
    emptyNote: empty ? emptyStageNote(id) : '',
  }
}

/** Mechanisms a caption of `id` may name: itself and its declared bases. */
export function allowedNames(id: MechanismId): readonly MechanismId[] {
  return [id, ...(CAPTION_BASES[id] ?? [])]
}

/**
 * Mechanism names found in `text` that `id` may not mention. A name counts only as a whole word, so "CSA2" is not
 * a mention of CSA and "MSA" is not a mention of SA.
 */
export function foreignMechanisms(id: MechanismId, text: string, all: readonly MechanismId[]): MechanismId[] {
  const allowed = new Set(allowedNames(id))
  return all.filter(other => !allowed.has(other) && new RegExp(`(?<![A-Za-z0-9])${TERMS[other].short}(?![A-Za-z0-9])`).test(text))
}
