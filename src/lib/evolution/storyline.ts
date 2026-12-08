// Resolves storyline beats against the catalog. Pure.
import { ARCHITECTURE_MODELS } from '../../data/architectureModels'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { STORY_BEATS, type StoryBeat } from '../../data/evolutionStoryline'

export interface ResolvedBeat {
  /** Curated models, in the beat's reading order. */
  exemplars: ArchitectureModel[]
  /** Other models that list one of the beat's terms on a disclosed axis, oldest first. */
  matches: ArchitectureModel[]
}

export type BeatRole = 'exemplar' | 'match'

export function getBeat(id: string | null | undefined): StoryBeat | undefined {
  return STORY_BEATS.find(b => b.id === id)
}

export function resolveBeat(beat: StoryBeat, models: readonly ArchitectureModel[] = ARCHITECTURE_MODELS): ResolvedBeat {
  const exemplars = beat.exemplarIds.flatMap(id => models.find(m => m.id === id) ?? [])
  const curated = new Set(exemplars.map(m => m.id))
  const matches = models
    .filter(m => !curated.has(m.id) && m.changes.some(c => c.disclosed && c.terms.some(t => beat.terms.includes(t))))
    .sort((a, b) => a.released.localeCompare(b.released) || a.name.localeCompare(b.name))
  return { exemplars, matches }
}

/** modelId → role for one beat, for highlighting nodes and rows. */
export function beatRoles(beat: StoryBeat, models: readonly ArchitectureModel[] = ARCHITECTURE_MODELS): Map<string, BeatRole> {
  const { exemplars, matches } = resolveBeat(beat, models)
  const roles = new Map<string, BeatRole>()
  for (const m of matches) roles.set(m.id, 'match')
  for (const m of exemplars) roles.set(m.id, 'exemplar')
  return roles
}

/** The beats a model is a curated exemplar of, in storyline order. */
export function beatsForModel(id: string): StoryBeat[] {
  return STORY_BEATS.filter(b => b.exemplarIds.includes(id))
}

/** Position helpers for the Prev / Next stepper. `null` = no beat active. */
export function adjacentBeat(current: string | null, direction: 1 | -1): string | null {
  const index = STORY_BEATS.findIndex(b => b.id === current)
  if (index === -1) return direction === 1 ? STORY_BEATS[0].id : null
  return STORY_BEATS[index + direction]?.id ?? null
}
