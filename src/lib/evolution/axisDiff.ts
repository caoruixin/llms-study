// Per-axis diff of a catalog model against a baseline. Pure.
//
// The diff is computed on TERM SETS, never on label strings: labels are free text ("DSA + IndexShare · inherited",
// every training axis) and would report changes that did not happen. Where the term sets alone mislead — a change
// that has no TermId, a tag one entry carries and the other does not — a reviewed `delta` on the axis overrides the
// result. A delta is authored against the model's DEFAULT baseline (its predecessor, or the Classic Transformer when
// it has none) and is ignored for any other baseline.
import { ARCHITECTURE_MODELS, CLASSIC_BASELINE, getArchitectureModel } from '../../data/architectureModels'
import { TERMS } from '../../data/architectureTerms'
import { ARCHITECTURE_AXES, type ArchitectureChange, type ArchitectureModel, type AxisId, type TermId } from '../../data/architectureTypes'
import { compareReleased } from './releaseDate'

export type AxisStatus = 'new' | 'changed' | 'same' | 'undisclosed' | 'no-baseline'
export type BaselineKind = 'predecessor' | 'classic'

export interface AxisDiff {
  axis: AxisId
  status: AxisStatus
  /** Terms on this axis that the baseline has on NO axis. */
  introducedTerms: TermId[]
  /** Terms on the baseline's axis that this model lists on NO axis ("no longer listed", not proof of removal). */
  removedTerms: TermId[]
  change: ArchitectureChange
  baseline: ArchitectureChange
  /** The authored override that produced this row, when one applied. */
  delta?: ArchitectureChange['delta']
}

export interface DiffOptions {
  /** What the baseline is. Decides whether authored deltas apply and enables the Classic-baseline label rules. */
  kind?: BaselineKind
}

/**
 * Labels that mean the same as the Classic Transformer baseline on an axis that carries no terms. Used only when the
 * baseline is the Classic Transformer, whose labels are fixed and reviewed; any other term-less label counts as
 * changed there. (Against a predecessor, equal term sets mean "same" unless a delta says otherwise.)
 */
export const CLASSIC_SAME_LABELS: Partial<Record<AxisId, readonly string[]>> = {
  ffn: ['Dense FFN'],
  decoding: ['Autoregressive LM Head', 'Thinking / Non-thinking', 'Autoregressive · Thinking', 'Autoregressive Generation', 'Autoregressive · Thinking Effort'],
}

const termsOf = (changes: readonly ArchitectureChange[]) => new Set(changes.flatMap(c => (c.disclosed ? c.terms : [])))
const byAxis = (changes: readonly ArchitectureChange[], axis: AxisId) => changes.find(c => c.axis === axis)!

/** The baseline a model is compared with by default: its predecessor when it has one, else the Classic Transformer. */
export function defaultBaselineKind(model: ArchitectureModel): BaselineKind {
  return model.predecessorId && getArchitectureModel(model.predecessorId) ? 'predecessor' : 'classic'
}

export function baselineChanges(model: ArchitectureModel, kind: BaselineKind): ArchitectureChange[] {
  const predecessor = kind === 'predecessor' ? getArchitectureModel(model.predecessorId ?? null) : undefined
  return predecessor ? predecessor.changes : CLASSIC_BASELINE
}

export function diffAxes(model: ArchitectureModel, baseline: readonly ArchitectureChange[], options: DiffOptions = {}): AxisDiff[] {
  const kind = options.kind
  const useDeltas = kind !== undefined && kind === defaultBaselineKind(model)
  const baselineTerms = termsOf(baseline)
  const modelTerms = termsOf(model.changes)

  return ARCHITECTURE_AXES.map(({ id: axis }) => {
    const change = byAxis(model.changes, axis)
    const base = byAxis(baseline, axis)
    const row = (status: AxisStatus, introducedTerms: TermId[] = [], removedTerms: TermId[] = [], delta?: ArchitectureChange['delta']): AxisDiff => ({
      axis, status, introducedTerms, removedTerms, change, baseline: base, delta,
    })
    if (!change.disclosed) return row('undisclosed')

    const delta = useDeltas ? change.delta : undefined
    const comparable = base.disclosed
    const introduced = comparable ? change.terms.filter(t => !baselineTerms.has(t)) : []
    const removed = comparable ? base.terms.filter(t => !modelTerms.has(t)) : []

    if (delta) {
      const same = delta.status === 'same'
      return row(delta.status, delta.introduced ?? (same ? [] : introduced), delta.removed ?? (same ? [] : removed), delta)
    }
    if (!comparable) return row('no-baseline')
    if (introduced.length) return row('new', introduced, removed)
    if (removed.length) return row('changed', introduced, removed)
    if (kind === 'classic') {
      // The classic baseline's training line is a historical placeholder, not something to compare a recipe with.
      if (axis === 'training') return row('no-baseline')
      const same = change.label === base.label || (CLASSIC_SAME_LABELS[axis] ?? []).includes(change.label)
      return row(same ? 'same' : 'changed')
    }
    return row('same')
  })
}

/** Diff against the model's own predecessor or the Classic Transformer. */
export function diffModel(model: ArchitectureModel, kind: BaselineKind = defaultBaselineKind(model)): AxisDiff[] {
  const resolved = kind === 'predecessor' && defaultBaselineKind(model) !== 'predecessor' ? 'classic' : kind
  return diffAxes(model, baselineChanges(model, resolved), { kind: resolved })
}

// Axis priority for the two badges a map node can carry. Training never produces a badge: a model whose only
// difference is its training is shown as "no architecture change".
const HEADLINE_AXES: AxisId[] = ['attention', 'residual', 'input', 'ffn', 'decoding', 'topology', 'position']
export const MAX_HEADLINE = 2

// Compact badge text for terms whose `short` name is a phrase (map nodes are narrow).
const BADGE_TEXT: Partial<Record<TermId, string>> = { 'kv-sharing': 'KV Sharing', state: 'State', indexer: 'Indexer', ngram: 'N-gram' }
export const badgeText = (term: TermId): string => BADGE_TEXT[term] ?? TERMS[term].short

/**
 * Tags that only some entries carry although older entries describe the same thing in prose (V3.2-Exp has an indexer,
 * GDN / KDA are recurrent state). "Earliest in this catalog" is not shown for them.
 */
export const FIRST_SEEN_UNRELIABLE: ReadonlySet<TermId> = new Set<TermId>(['indexer', 'state', 'kv-sharing', 'rope'])

export interface HeadlineBadge {
  sign: '+' | '~'
  text: string
  term?: TermId
  axis: AxisId
}

/** Every badge candidate in priority order (introduced terms, then authored badges for term-less changes). */
export function headlineCandidates(model: ArchitectureModel, kind: BaselineKind = defaultBaselineKind(model)): HeadlineBadge[] {
  const rows = diffModel(model, kind)
  const out: HeadlineBadge[] = []
  const seenTerms = new Set<TermId>()
  for (const axis of HEADLINE_AXES) {
    const row = rows.find(r => r.axis === axis)!
    if (row.status !== 'new' && row.status !== 'changed') continue
    for (const term of row.introducedTerms) {
      if (seenTerms.has(term)) continue
      seenTerms.add(term)
      out.push({ sign: '+', text: badgeText(term), term, axis })
    }
    if (row.delta?.badge) out.push({ sign: row.status === 'new' ? '+' : '~', text: row.delta.badge, axis })
  }
  return out
}

/** The (at most two) badges shown on a map node and a list row. The story's `headline` overrides the term badges. */
export function headlineBadges(model: ArchitectureModel): HeadlineBadge[] {
  const candidates = headlineCandidates(model)
  const override = model.story?.headline
  if (override?.length) {
    return override.slice(0, MAX_HEADLINE).map(term => candidates.find(c => c.term === term) ?? { sign: '+' as const, text: badgeText(term), term, axis: 'attention' as AxisId })
  }
  return candidates.slice(0, MAX_HEADLINE)
}

/** Terms the model introduces versus its default baseline, most important first (max 2). */
export function headlineTerms(model: ArchitectureModel): TermId[] {
  const override = model.story?.headline
  if (override?.length) return override.slice(0, MAX_HEADLINE)
  return headlineCandidates(model).flatMap(c => (c.term ? [c.term] : [])).slice(0, MAX_HEADLINE)
}

/** True when nothing but (possibly) the training axis differs from the default baseline. */
export function hasArchitectureChange(model: ArchitectureModel): boolean {
  return diffModel(model).some(r => r.axis !== 'training' && (r.status === 'new' || r.status === 'changed'))
}

export interface DiffSummary {
  introduced: TermId[]
  removed: TermId[]
  badges: HeadlineBadge[]
  counts: Record<AxisStatus, number>
}

/** Model-level roll-up of a diff: unique introduced / dropped terms and how many axes fall in each status. */
export function summarizeDiff(rows: readonly AxisDiff[]): DiffSummary {
  const introduced: TermId[] = []
  const removed: TermId[] = []
  const badges: HeadlineBadge[] = []
  const counts: Record<AxisStatus, number> = { new: 0, changed: 0, same: 0, undisclosed: 0, 'no-baseline': 0 }
  for (const axis of [...HEADLINE_AXES, 'training' as AxisId]) {
    const row = rows.find(r => r.axis === axis)
    if (!row) continue
    counts[row.status] += 1
    for (const t of row.introducedTerms) if (!introduced.includes(t)) introduced.push(t)
    for (const t of row.removedTerms) if (!removed.includes(t)) removed.push(t)
    if (row.delta?.badge && (row.status === 'new' || row.status === 'changed')) badges.push({ sign: row.status === 'new' ? '+' : '~', text: row.delta.badge, axis })
  }
  return { introduced, removed: removed.filter(t => !introduced.includes(t)), badges, counts }
}

export interface TermFirstSeen {
  /** The earliest entries that list the term: several ids when their order is unknown (same month, month precision). */
  modelIds: string[]
  /** The earliest of their release strings. */
  released: string
}

/**
 * For every term, the catalog entries that list it on a disclosed axis and have no strictly earlier entry doing so.
 * "Earliest in this catalog" — not a claim about who invented the mechanism.
 */
export function termFirstSeen(models: readonly ArchitectureModel[] = ARCHITECTURE_MODELS): Partial<Record<TermId, TermFirstSeen>> {
  const holders = new Map<TermId, ArchitectureModel[]>()
  for (const model of models) {
    for (const term of termsOf(model.changes)) holders.set(term, [...(holders.get(term) ?? []), model])
  }
  const out: Partial<Record<TermId, TermFirstSeen>> = {}
  for (const [term, list] of holders) {
    const earliest = list.filter(m => !list.some(other => compareReleased(other.released, m.released) < 0))
    const sorted = [...earliest].sort((x, y) => x.released.localeCompare(y.released) || x.id.localeCompare(y.id))
    out[term] = { modelIds: sorted.map(m => m.id), released: sorted[0].released }
  }
  return out
}
