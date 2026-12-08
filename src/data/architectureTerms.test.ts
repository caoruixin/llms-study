import { describe, expect, it } from 'vitest'
import { CONCEPTS, CONCEPT_IDS, MECHANISMS, TERMS, TERM_PLAIN, type ConceptId } from './architectureTerms'
import type { TermId } from './architectureTypes'

const EXPECTED_CONCEPTS: ConceptId[] = ['query', 'key', 'value', 'attention-head', 'dot-product', 'softmax', 'causal-mask', 'attention-weight', 'latent', 'sliding-window', 'state-matrix', 'kv-cache', 'prefill', 'decode', 'total-active', 'moe-router', 'rmsnorm', 'pre-norm', 'swiglu', 'rope-basics', 'low-bit', 'qat', 'ablation', 'draft-head', 'linear-attention', 'context-window', 'top-k']
const numbers = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? []

describe('Background concepts', () => {
  it('covers every concept id with an English name, a Chinese name and a short explanation', () => {
    expect([...CONCEPT_IDS].sort()).toEqual([...EXPECTED_CONCEPTS].sort())
    for (const id of EXPECTED_CONCEPTS) {
      const c = CONCEPTS[id]
      expect(c.id).toBe(id)
      expect(c.english.trim().length, id).toBeGreaterThan(2)
      expect(c.chinese.trim().length, id).toBeGreaterThan(1)
      expect(c.explanation.trim().length, id).toBeGreaterThan(20)
      expect(c.explanation.length, `${id}: keep it to one or two sentences`).toBeLessThanOrEqual(120)
      expect(c.explanation.endsWith('。'), id).toBe(true)
    }
  })

  it('stays separate from TERMS, so the catalog feature filter and the mechanism list are unaffected', () => {
    const termIds = Object.keys(TERMS)
    for (const id of CONCEPT_IDS) expect(termIds, id).not.toContain(id)
    expect(termIds).toHaveLength(27)
    expect(MECHANISMS).toHaveLength(13)
  })
})

describe('Plain-language term glosses', () => {
  it('gives every term one plain line that adds no number of its own', () => {
    for (const id of Object.keys(TERMS) as TermId[]) {
      const plain = TERM_PLAIN[id]
      expect(plain, id).toBeTruthy()
      expect(plain!.endsWith('。'), id).toBe(true)
      expect(plain!.length, id).toBeLessThanOrEqual(60)
      // A gloss only rephrases the formal explanation: any digit it uses must already be there.
      for (const n of numbers(plain!)) expect(numbers(TERMS[id].explanation), `${id}: ${n}`).toContain(n)
    }
    expect(Object.keys(TERM_PLAIN).sort()).toEqual(Object.keys(TERMS).sort())
  })
})
