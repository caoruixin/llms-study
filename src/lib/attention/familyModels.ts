// "Where models use it · 哪些模型在用" for chapter 3 of the Guided lesson: catalog models that list a mechanism.
// Pure: the catalog is passed in. Nothing is typed in by hand — a model appears here only because its catalog entry
// lists the mechanism in `mechanisms`.
import type { ArchitectureModel, MechanismId } from '../../data/architectureTypes'

export interface MechanismUser {
  id: string
  name: string
  released: string
  /**
   * True when the mechanism name is this catalog's classification for the model (from config fields, head counts or
   * identity with a predecessor) rather than the vendor's own term for it. The UI says "classified".
   */
  classified: boolean
}

/** True when a model's entry marks the mechanism as the catalog's own classification on any axis. */
export function isClassified(model: ArchitectureModel, mechanism: MechanismId): boolean {
  return model.changes.some(change => change.classified?.includes(mechanism) ?? false)
}

/**
 * Up to `limit` catalog models that list `mechanism`: vendor-named ones before classified ones, newest first
 * (a `YYYY-MM` release sorts as that month; ties keep catalog order).
 */
export function modelsUsing(mechanism: MechanismId, models: readonly ArchitectureModel[], limit = 3): MechanismUser[] {
  return models
    .filter(model => model.mechanisms.includes(mechanism))
    .map((model, index) => ({ user: { id: model.id, name: model.name, released: model.released, classified: isClassified(model, mechanism) }, index }))
    .sort((a, b) => Number(a.user.classified) - Number(b.user.classified) || b.user.released.localeCompare(a.user.released) || a.index - b.index)
    .slice(0, limit)
    .map(item => item.user)
}

/** How many catalog models list the mechanism at all. */
export function countModelsUsing(mechanism: MechanismId, models: readonly ArchitectureModel[]): number {
  return models.filter(model => model.mechanisms.includes(mechanism)).length
}
