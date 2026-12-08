// The ids an evolution-tab URL may legitimately refer to, taken from the catalog data.
import { ARCHITECTURE_MODELS } from '../../data/architectureModels'
import { TERMS } from '../../data/architectureTerms'
import { VENDORS } from '../../data/architectureVendors'
import { STORY_BEATS } from '../../data/evolutionStoryline'
import type { EvolutionKnown } from '../architectureUrl'

export const EVOLUTION_KNOWN: EvolutionKnown = {
  models: new Set(ARCHITECTURE_MODELS.map(m => m.id)),
  beats: new Set(STORY_BEATS.map(b => b.id)),
  vendors: new Set(VENDORS.map(v => v.id)),
  features: new Set(Object.keys(TERMS)),
}
