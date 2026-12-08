// Counting for chapter 2 of the Guided lesson ("Why a KV cache"): how much work a cache saves, and what it costs
// to keep. Pure and light — no React, no Lab engine. cacheCost.test.ts checks the size formula against the Lab
// engine's own memory ledger for MHA / GQA / MQA, so the lesson and the Lab can never disagree.

/** 1 + 2 + … + n. */
export const triangular = (n: number): number => (n * (n + 1)) / 2

export interface ProjectionCounts {
  /** K/V computations at each generation step without a cache: step t recomputes the whole prefix, t tokens. */
  withoutPerStep: number[]
  /** With a cache: one new token per step. */
  withPerStep: number[]
  /** Totals after n steps: n(n+1)/2 and n. */
  without: number
  with: number
}

/**
 * How many times "the K and V of one token" are computed while n tokens are produced one at a time, in one layer.
 * Without a cache every step recomputes K/V for the whole prefix; with a cache each token's K/V are computed once.
 */
export function projectionCounts(n: number): ProjectionCounts {
  if (!Number.isInteger(n) || n < 0) throw new Error('Token count must be a non-negative integer')
  const steps = Array.from({ length: n }, (_, i) => i + 1)
  return { withoutPerStep: steps, withPerStep: steps.map(() => 1), without: triangular(n), with: n }
}

/** What happens to the K/V of token `j` (0-based) at generation step `t` (0-based). */
export type KvCellState = 'computed' | 'reused' | 'none'
export function kvCellState(t: number, j: number, cached: boolean): KvCellState {
  if (j > t) return 'none'
  if (!cached) return 'computed'
  return j === t ? 'computed' : 'reused'
}

export interface CacheConfig {
  layers: number
  /** How many K/V sets one layer stores per token. Plain multi-head attention: one per head. */
  kvHeads: number
  /** Size of one K (or one V) vector. */
  headDim: number
  /** Bytes per stored number: 2 for FP16. */
  bytesPerElement: number
}

/** Numbers stored for ONE token: a K and a V (× 2) for every layer and every K/V head. */
export function kvElementsPerToken(config: Pick<CacheConfig, 'layers' | 'kvHeads' | 'headDim'>): number {
  return config.layers * config.kvHeads * config.headDim * 2
}

export function kvBytesPerToken(config: CacheConfig): number {
  return kvElementsPerToken(config) * config.bytesPerElement
}

/** Cache size for `context` tokens held by each of `concurrency` requests. Linear in both. */
export function kvCacheBytes(config: CacheConfig, context: number, concurrency = 1): number {
  if (![context, concurrency].every(value => Number.isFinite(value) && value >= 0)) throw new Error('Context and concurrency must be non-negative numbers')
  return kvBytesPerToken(config) * context * concurrency
}

/**
 * The worked example of the "What the cache costs" step. Round numbers chosen so the sizes come out clean
 * (640 KiB per token, 5 GiB at 8,192 tokens) — an EXAMPLE, deliberately not the shape of a model named in the
 * catalog or in the reference table (the first version used 32 × 32 × 128, which is a well-known 7B model's).
 */
export const EXAMPLE_CACHE_CONFIG: CacheConfig = { layers: 40, kvHeads: 64, headDim: 64, bytesPerElement: 2 }

/** The lesson's own sentence: one layer, four heads, four numbers per K or V. */
export const LESSON_CACHE_CONFIG: CacheConfig = { layers: 1, kvHeads: 4, headDim: 4, bytesPerElement: 2 }

/** Context lengths offered by the slider (powers of two, 1K … 1M) and the concurrency choices. */
export const CONTEXT_EXPONENTS = { min: 10, max: 20, default: 13 } as const
export const CONCURRENCY_CHOICES = [1, 4, 16, 64, 256] as const

/** Sequence lengths of the "longer sentences" table of the recompute step. */
export const RECOMPUTE_LENGTHS = [6, 100, 1000, 8192, 100000] as const
