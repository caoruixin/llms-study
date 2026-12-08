// "Storage and reads at a glance" for chapter 3 of the Guided lesson: what each of the 13 mechanisms stores per
// token, whether that grows with context, and how much one head reads per step.
//
// Nothing is typed in by hand: every number is read from the Lab engine — the trace's own storage objects and read
// sets at the LAST token of the Lab's sentence, and `memoryLedger` for the growth per token — so the table equals
// what the Lab's Memory ledger, "Reads this step" line and State growth chart show. These are the Lab's
// TEACHING-FIXTURE numbers (4 heads, d = 4, window 3, Top-2 …), never a real model's.
//
// Imports the Lab engine, so this module is only loaded by the lazy chapter-3 chunk (and by tests).
import { MECHANISMS } from '../../data/architectureTerms'
import type { MechanismId } from '../../data/architectureTypes'
import { LAYERS, TOKENS, buildAttentionTrace, isRecurrent, kvHeadCount, memoryLedger } from './engine'
import { LESSON_FAMILIES, familyOf, type FamilyId } from './families'

/** How a mechanism's stored state behaves as the context gets longer. */
export type GrowthKind =
  /** Something is appended for every token (or every block of tokens): the cache grows with context. */
  | 'per-token'
  /** Bounded by a window: once the window is full, a new token replaces an old one. */
  | 'window'
  /** A fixed-size state, allocated once: no per-token growth at all. */
  | 'fixed-state'

export type ReadStats =
  /**
   * Cache entries one head reads at the last token; `perHead[h]` for H0…H3. `summaries` of H0's entries are
   * compressed summaries (each standing for several tokens), the rest are single tokens.
   */
  | { kind: 'entries'; perHead: number[]; min: number; max: number; summaries: number }
  /** No cache entries are read: each head reads its own state matrix. */
  | { kind: 'state'; states: number }
  /** A structure-only trace: reads are drawn, not computed. */
  | { kind: 'structure' }

export interface MechanismStats {
  id: MechanismId
  family: FamilyId
  /**
   * How many layers the numbers cover. 1 for every mechanism whose Lab trace computes one layer; 4 for CSA2, whose
   * whole point is what four layers share, so its ledger is the four layers together.
   */
  layers: number
  /** Tokens in the Lab's sentence: the "last token" is token number `tokens`. */
  tokens: number
  /** K/V sets one layer of the Lab's trace keeps for this mechanism (the engine's `kvHeadCount`); 0 for a state. */
  kvSets: number
  /** Everything stored once the last token is in: the Lab's Memory ledger at that token. */
  stored: { elements: number; bytes: number }
  growth: {
    kind: GrowthKind
    /** Bytes and numbers added per new token at long context, averaged over one block period; 0 unless `per-token`. */
    bytesPerToken: number
    elementsPerToken: number
    /** `bytesPerToken ÷ layers`: comparable across mechanisms. */
    bytesPerTokenPerLayer: number
  }
  reads: ReadStats
}

/** Where the growth per token is measured: far beyond every window, over a span every block size divides. */
export const GROWTH_PROBE = { from: 1024, span: 4 } as const

/** The layers a mechanism's Lab trace accounts for. */
export const statsLayers = (id: MechanismId): number => (id === 'csa2' ? LAYERS : 1)

export function mechanismStats(id: MechanismId): MechanismStats {
  const trace = buildAttentionTrace(id)
  const last = trace.steps[trace.steps.length - 1]
  const layers = statsLayers(id)
  const near = memoryLedger(id, GROWTH_PROBE.from, 1, layers)
  const far = memoryLedger(id, GROWTH_PROBE.from + GROWTH_PROBE.span, 1, layers)
  const bytesPerToken = (far.bytes - near.bytes) / GROWTH_PROBE.span
  const elementsPerToken = (far.elements - near.elements) / GROWTH_PROBE.span
  const kind: GrowthKind = isRecurrent(id) ? 'fixed-state' : bytesPerToken === 0 ? 'window' : 'per-token'
  let reads: ReadStats
  if (last.structural) reads = { kind: 'structure' }
  else if (isRecurrent(id)) reads = { kind: 'state', states: last.heads.length }
  else {
    const perHead = last.heads.map(head => head.entries.filter(entry => entry.selected).length)
    const summaries = last.heads[0].entries.filter(entry => entry.selected && entry.kind === 'summary').length
    reads = { kind: 'entries', perHead, min: Math.min(...perHead), max: Math.max(...perHead), summaries }
  }
  return {
    id,
    family: familyOf(id).id,
    layers,
    tokens: TOKENS.length,
    kvSets: isRecurrent(id) ? 0 : kvHeadCount(id),
    stored: { elements: last.memory.elements, bytes: last.memory.bytes },
    growth: { kind, bytesPerToken, elementsPerToken, bytesPerTokenPerLayer: bytesPerToken / layers },
    reads,
  }
}

let cached: MechanismStats[] | null = null
/** All 13, in family order (the families of chapter 3, members in teaching order). Computed once. */
export function allMechanismStats(): MechanismStats[] {
  cached ??= LESSON_FAMILIES.flatMap(family => family.mechanisms).map(mechanismStats)
  return cached
}

export function statsOf(id: MechanismId): MechanismStats {
  return allMechanismStats().find(row => row.id === id)!
}

export type StatsSort = 'family' | 'growth' | 'reads'

/** The one number `reads` sorts by: entries read by the busiest head; a state or a structure-only trace sorts last. */
const readRank = (row: MechanismStats): number => (row.reads.kind === 'entries' ? row.reads.max : Number.POSITIVE_INFINITY)

/** A sorted copy. `family` is the teaching order; the other two put the smallest first and keep family order on ties. */
export function sortStats(rows: readonly MechanismStats[], by: StatsSort): MechanismStats[] {
  const order = new Map(LESSON_FAMILIES.flatMap(family => family.mechanisms).map((id, index) => [id, index]))
  const byFamily = (a: MechanismStats, b: MechanismStats) => order.get(a.id)! - order.get(b.id)!
  const key = by === 'growth' ? (row: MechanismStats) => row.growth.bytesPerTokenPerLayer : by === 'reads' ? readRank : () => 0
  return [...rows].sort((a, b) => key(a) - key(b) || byFamily(a, b))
}

/**
 * The decay a fixed-state mechanism applies before each write, one factor per key channel, as the Lab's trace uses
 * it (GDN: the same number for every channel; KDA: one per channel). Null for every other mechanism.
 */
export function decayOf(id: MechanismId): number[] | null {
  if (!isRecurrent(id)) return null
  return buildAttentionTrace(id).steps[0].heads[0].recurrent!.alpha
}

/** Sanity link to the catalog list: the stats cover exactly the 13 Lab mechanisms. */
export const STATS_MECHANISMS: readonly MechanismId[] = MECHANISMS
