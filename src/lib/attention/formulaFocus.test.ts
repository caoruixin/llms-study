import { describe, expect, it } from 'vitest'
import { MECHANISMS } from '../../data/architectureTerms'
import { ATTENTION_THEORY } from '../../data/attentionTheory'
import { stageIsEmpty } from './captions'
import { FORMULA_FOCUS, formulaClauses, splitClauses, unlitStages } from './formulaFocus'

describe('Lab formula focus', () => {
  it.each(MECHANISMS)('%s: one focus per clause of the audited equation, no more and no fewer', id => {
    const lines = ATTENTION_THEORY[id].equation.split('\n')
    expect(FORMULA_FOCUS[id]).toHaveLength(lines.length)
    lines.forEach((line, index) => expect(FORMULA_FOCUS[id][index], `${id} line ${index}: ${line}`).toHaveLength(splitClauses(line).length))
    // The strip shows the audited text verbatim.
    expect(formulaClauses(id).map(line => line.map(clause => clause.text).join('; ')).join('\n')).toBe(ATTENTION_THEORY[id].equation)
    for (const clause of formulaClauses(id).flat()) {
      expect(clause.stages.length, `${id}: "${clause.text}" lights for some stage`).toBeGreaterThan(0)
      for (const stage of clause.stages) { expect(stage).toBeGreaterThanOrEqual(0); expect(stage).toBeLessThanOrEqual(5) }
    }
  })

  it('never lights a clause on a stage that is empty for the mechanism', () => {
    for (const id of MECHANISMS) for (const clause of formulaClauses(id).flat()) for (const stage of clause.stages) expect(stageIsEmpty(id, stage), `${id} "${clause.text}" stage ${stage}`).toBe(false)
  })

  it('lights the expected clause for the classic stages', () => {
    const lit = (id: (typeof MECHANISMS)[number], stage: number) => formulaClauses(id).flat().filter(clause => clause.stages.includes(stage)).map(clause => clause.text)
    expect(lit('gqa', 0)).toEqual(['Qₕ = WQₕ x', 'Kⱼ,𝗀 = WK𝗀 xⱼ', 'Vⱼ,𝗀 = WV𝗀 xⱼ'])
    expect(lit('gqa', 3)).toEqual(['Aₕ = softmax(Qₕ K𝗀ᵀ / √d + causal mask)'])
    expect(lit('gqa', 4)).toEqual(['Oₕ = Σⱼ Aₕⱼ Vⱼ,𝗀'])
    expect(lit('gqa', 5)).toEqual(['y = Wᴼ Concat(O₀, O₁, O₂, O₃)'])
    expect(lit('gqa', 2)).toEqual([])
    expect(lit('kda', 2)).toEqual(['S̄ = Sprev diag(α)'])
    expect(lit('gdn', 2)).toEqual(['S̄ = α Sprev'])
    expect(lit('kda', 4)).toEqual(['ΔS = β r kᵀ', 'S = S̄ + ΔS'])
    expect(lit('kda', 5)).toEqual(['O = S q', 'y = Wᴼ Concat(O₀…O₃)'])
    expect(lit('dsa', 2)).toEqual(['Iₜⱼ = Σₐ wₐ ReLU(qᴵₜₐ · kᴵⱼ)', 'Jₜ = TopK₂(Iₜ)  // shared across Main Heads'])
    expect(lit('mla', 4)).toEqual(['Oₕ = Uᵥₕ Σⱼ aₕⱼ cⱼ'])
  })

  it('knows which stages have no clause of their own (the strip then says so)', () => {
    expect(unlitStages('gqa')).toEqual([2])
    expect(unlitStages('mla')).toEqual([2])
    expect(unlitStages('dsa')).toEqual([0, 1, 5])
    expect(unlitStages('kda')).toEqual([0, 1])
    expect(unlitStages('csa2')).toEqual([])
    expect(unlitStages('csa')).toEqual([0])
  })
})
