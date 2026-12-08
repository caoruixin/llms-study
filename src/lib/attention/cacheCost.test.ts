import { describe, expect, it } from 'vitest'
import type { MechanismId } from '../../data/architectureTypes'
import { CONCURRENCY_CHOICES, CONTEXT_EXPONENTS, EXAMPLE_CACHE_CONFIG, LESSON_CACHE_CONFIG, RECOMPUTE_LENGTHS, kvBytesPerToken, kvCacheBytes, kvCellState, kvElementsPerToken, projectionCounts, triangular } from './cacheCost'
import { DIM, HEADS, kvHeadCount, memoryLedger } from './engine'
import { formatBytes } from './format'
import { LESSON_FIXTURE, buildLesson } from './lesson'

describe('recomputing versus remembering', () => {
  it('counts 1 + 2 + … + n without a cache and n with one', () => {
    expect(projectionCounts(6)).toEqual({ withoutPerStep: [1, 2, 3, 4, 5, 6], withPerStep: [1, 1, 1, 1, 1, 1], without: 21, with: 6 })
    expect(projectionCounts(1)).toEqual({ withoutPerStep: [1], withPerStep: [1], without: 1, with: 1 })
    expect(projectionCounts(0)).toEqual({ withoutPerStep: [], withPerStep: [], without: 0, with: 0 })
    expect(() => projectionCounts(-1)).toThrow()
    expect(() => projectionCounts(2.5)).toThrow()
  })

  it('agrees with a brute-force walk over the generation steps, for every length up to 64', () => {
    for (let n = 0; n <= 64; n++) {
      let without = 0, cached = 0
      const seen = new Set<number>()
      for (let t = 0; t < n; t++) {
        // No cache: the K/V of every token of the prefix are computed again.
        for (let j = 0; j <= t; j++) without++
        // Cache: only a token that has no entry yet is computed.
        for (let j = 0; j <= t; j++) if (!seen.has(j)) { seen.add(j); cached++ }
      }
      const counts = projectionCounts(n)
      expect(counts.without, `n=${n}`).toBe(without)
      expect(counts.with, `n=${n}`).toBe(cached)
      expect(counts.withoutPerStep.reduce((a, b) => a + b, 0)).toBe(counts.without)
      expect(counts.withPerStep.reduce((a, b) => a + b, 0)).toBe(counts.with)
      expect(triangular(n)).toBe(without)
    }
  })

  it('the per-cell states of the picture add up to the same counts', () => {
    const n = 6
    for (const cached of [false, true]) {
      const counts = projectionCounts(n)
      for (let t = 0; t < n; t++) {
        const row = Array.from({ length: n }, (_, j) => kvCellState(t, j, cached))
        expect(row.filter(cell => cell === 'computed').length, `step ${t}`).toBe(cached ? counts.withPerStep[t] : counts.withoutPerStep[t])
        // Whatever the mode, step t needs the K/V of exactly t + 1 tokens, and never a future one.
        expect(row.filter(cell => cell !== 'none').length).toBe(t + 1)
        expect(row.slice(t + 1).every(cell => cell === 'none')).toBe(true)
        expect(row.filter(cell => cell === 'reused').length).toBe(cached ? t : 0)
      }
      // With a cache every token is computed exactly once — at the step it appears.
      if (cached) for (let j = 0; j < n; j++) expect(Array.from({ length: n }, (_, t) => kvCellState(t, j, true)).filter(cell => cell === 'computed')).toHaveLength(1)
    }
  })

  it('lists the lesson\'s own length first in the "longer sequences" table', () => {
    expect(RECOMPUTE_LENGTHS[0]).toBe(LESSON_FIXTURE.tokens.length)
    expect([...RECOMPUTE_LENGTHS]).toEqual([...RECOMPUTE_LENGTHS].sort((a, b) => a - b))
    expect(RECOMPUTE_LENGTHS.map(n => triangular(n))).toEqual([21, 5050, 500500, 33558528, 5000050000])
  })

  it('caching is valid because a causal model never changes an old token: a prefix computes the same numbers', () => {
    const full = buildLesson(LESSON_FIXTURE)
    for (let n = 1; n <= LESSON_FIXTURE.tokens.length; n++) {
      const prefix = buildLesson({ ...LESSON_FIXTURE, tokens: LESSON_FIXTURE.tokens.slice(0, n), embeddings: LESSON_FIXTURE.embeddings.slice(0, n) })
      prefix.heads.forEach((head, h) => {
        // The K and V a cache would hold for the first n tokens are the ones the full sentence uses…
        expect(head.keys).toEqual(full.heads[h].keys.slice(0, n))
        expect(head.values).toEqual(full.heads[h].values.slice(0, n))
        // …and every row computed so far is unchanged by the tokens that arrive later.
        for (let t = 0; t < n; t++) {
          expect(head.rows[t].weights).toEqual(full.heads[h].rows[t].weights.slice(0, n))
          expect(head.rows[t].output).toEqual(full.heads[h].rows[t].output)
        }
      })
    }
  })
})

describe('what the cache costs', () => {
  it('stores a K and a V for every layer and every head: layers × heads × head_dim × 2 per token', () => {
    expect(kvElementsPerToken({ layers: 1, kvHeads: 1, headDim: 1 })).toBe(2)
    expect(kvElementsPerToken({ layers: 4, kvHeads: 4, headDim: 4 })).toBe(128)
    expect(kvElementsPerToken({ layers: 3, kvHeads: 5, headDim: 7 })).toBe(3 * 5 * 7 * 2)
    expect(kvBytesPerToken({ layers: 4, kvHeads: 4, headDim: 4, bytesPerElement: 2 })).toBe(256)
  })

  it('grows linearly with context and multiplies with concurrent requests', () => {
    const config = { layers: 2, kvHeads: 3, headDim: 5, bytesPerElement: 2 }
    const one = kvCacheBytes(config, 1)
    expect(one).toBe(2 * 3 * 5 * 2 * 2)
    for (const context of [0, 1, 6, 1000, 2 ** 20]) for (const concurrency of [1, 4, 256]) {
      expect(kvCacheBytes(config, context, concurrency)).toBe(one * context * concurrency)
    }
    expect(kvCacheBytes(config, 2000) / kvCacheBytes(config, 1000)).toBe(2)
    expect(() => kvCacheBytes(config, -1)).toThrow()
    expect(() => kvCacheBytes(config, 10, Number.NaN)).toThrow()
  })

  it('equals the Lab engine\'s memory ledger for the mechanisms that only store K/V (MHA, GQA, MQA)', () => {
    for (const id of ['mha', 'gqa', 'mqa'] as MechanismId[]) for (const layers of [1, 4]) for (const length of [1, 8, 100, 8192]) for (const batch of [1, 16]) {
      const config = { layers, kvHeads: kvHeadCount(id), headDim: DIM, bytesPerElement: 2 }
      const ledger = memoryLedger(id, length, batch, layers)
      expect(kvCacheBytes(config, length, batch), `${id} L=${length} layers=${layers} batch=${batch}`).toBe(ledger.bytes)
      expect(kvElementsPerToken(config) * length * batch).toBe(ledger.elements)
    }
  })

  it('the lesson\'s own cache is the K and V numbers the lesson actually holds', () => {
    const lesson = buildLesson(LESSON_FIXTURE)
    const held = lesson.heads.reduce((sum, head) => sum + head.keys.flat().length + head.values.flat().length, 0)
    expect(LESSON_CACHE_CONFIG).toEqual({ layers: 1, kvHeads: lesson.heads.length, headDim: lesson.d, bytesPerElement: 2 })
    expect(LESSON_CACHE_CONFIG.kvHeads).toBe(HEADS)
    expect(kvElementsPerToken(LESSON_CACHE_CONFIG) * LESSON_FIXTURE.tokens.length).toBe(held)
    expect(held).toBe(192)
    expect(formatBytes(kvCacheBytes(LESSON_CACHE_CONFIG, 6))).toBe('384 B')
  })

  it('the worked example is round numbers: 640 KiB per token, 5 GiB at 8,192 tokens, 80 GiB for 16 requests', () => {
    expect(EXAMPLE_CACHE_CONFIG).toEqual({ layers: 40, kvHeads: 64, headDim: 64, bytesPerElement: 2 })
    expect(kvElementsPerToken(EXAMPLE_CACHE_CONFIG)).toBe(327680)
    expect(formatBytes(kvBytesPerToken(EXAMPLE_CACHE_CONFIG))).toBe('640 KiB')
    expect(formatBytes(kvCacheBytes(EXAMPLE_CACHE_CONFIG, 8192))).toBe('5 GiB')
    expect(formatBytes(kvCacheBytes(EXAMPLE_CACHE_CONFIG, 8192, 16))).toBe('80 GiB')
    expect(formatBytes(kvCacheBytes(EXAMPLE_CACHE_CONFIG, 2 ** 20, 1))).toBe('640 GiB')
    // Every cell the step can show is a short number: at most two decimals, in every unit.
    for (let exponent = CONTEXT_EXPONENTS.min; exponent <= CONTEXT_EXPONENTS.max + 1; exponent++) for (const requests of CONCURRENCY_CHOICES) {
      const text = formatBytes(kvCacheBytes(EXAMPLE_CACHE_CONFIG, 2 ** exponent / 2, requests))
      expect(text, `2^${exponent - 1} × ${requests}`).toMatch(/^\d{1,4}(\.\d{1,2})? (MiB|GiB|TiB)$/)
    }
    // Not the shape the first version used (32 × 32 × 128 — a well-known 7B model's), and not attributed to a model.
    expect([EXAMPLE_CACHE_CONFIG.layers, EXAMPLE_CACHE_CONFIG.kvHeads, EXAMPLE_CACHE_CONFIG.headDim]).not.toEqual([32, 32, 128])
  })

  it('offers context lengths from 1K to 1M and the Lab\'s concurrency choices', () => {
    expect(CONTEXT_EXPONENTS).toEqual({ min: 10, max: 20, default: 13 })
    expect(2 ** CONTEXT_EXPONENTS.default).toBe(8192)
    expect([...CONCURRENCY_CHOICES]).toEqual([1, 4, 16, 64, 256])
  })
})
