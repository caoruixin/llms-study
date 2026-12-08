// The lineage of a model inside the catalog: its `predecessorId` chain back to the root and forward along its
// successors. Pure. `predecessorId` is a comparison baseline, so every step carries its `predecessorKind`.
import type { ArchitectureModel, PredecessorKind } from '../../data/architectureTypes'
import { parseReleased } from './releaseDate'

export interface LineageStep {
  id: string
  /** How this model relates to the previous step (undefined for the root of the chain). */
  kind?: PredecessorKind
  current: boolean
}

export interface LineageBranch {
  /** A model on the chain … */
  fromId: string
  /** … and its other direct descendants, which the chain does not pass through (oldest first). */
  steps: { id: string; kind: PredecessorKind }[]
}

export interface Lineage {
  /** Root → … → the model → … → the end of its main line. A single step when the model has no lineage. */
  chain: LineageStep[]
  branches: LineageBranch[]
}

const byRelease = (a: ArchitectureModel, b: ArchitectureModel) => parseReleased(a.released).t - parseReleased(b.released).t || a.id.localeCompare(b.id)

export function lineageOf(id: string, models: readonly ArchitectureModel[]): Lineage {
  const byId = new Map(models.map(m => [m.id, m]))
  const model = byId.get(id)
  if (!model) return { chain: [], branches: [] }
  const childrenOf = (parentId: string) => models.filter(m => m.predecessorId === parentId).sort(byRelease)
  const kindOf = (m: ArchitectureModel): PredecessorKind => m.predecessorKind ?? 'successor'
  const depth = (m: ArchitectureModel, seen = new Set<string>()): number => {
    if (seen.has(m.id)) return 0
    seen.add(m.id)
    return 1 + Math.max(0, ...childrenOf(m.id).map(child => depth(child, seen)))
  }
  // Where the line continues when a model has several descendants: a true successor first, then the branch that
  // goes on longest, then the earlier release.
  const mainChild = (m: ArchitectureModel): ArchitectureModel | undefined => {
    const children = childrenOf(m.id)
    return [...children].sort((a, b) => Number(kindOf(b) === 'successor') - Number(kindOf(a) === 'successor') || depth(b) - depth(a) || byRelease(a, b))[0]
  }

  const line: ArchitectureModel[] = [model]
  const seen = new Set([model.id])
  for (let p = byId.get(model.predecessorId ?? ''); p && !seen.has(p.id); p = byId.get(p.predecessorId ?? '')) { line.unshift(p); seen.add(p.id) }
  for (let next = mainChild(model); next && !seen.has(next.id); next = mainChild(next)) { line.push(next); seen.add(next.id) }

  const chain: LineageStep[] = line.map((m, i) => ({ id: m.id, kind: i === 0 ? undefined : kindOf(m), current: m.id === id }))
  const branches: LineageBranch[] = line.flatMap(m => {
    const others = childrenOf(m.id).filter(child => !seen.has(child.id))
    return others.length ? [{ fromId: m.id, steps: others.map(child => ({ id: child.id, kind: kindOf(child) })) }] : []
  })
  return { chain, branches }
}
