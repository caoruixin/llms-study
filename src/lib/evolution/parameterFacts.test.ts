import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, getArchitectureModel } from '../../data/architectureModels'
import { compareRows } from './compareRows'
import { formatParamsB, parameterFacts } from './parameterFacts'

const model = (id: string) => getArchitectureModel(id)!

describe('parameter facts', () => {
  it('formats billions and trillions', () => {
    expect(formatParamsB(671)).toBe('671B')
    expect(formatParamsB(6.5)).toBe('6.5B')
    expect(formatParamsB(1600)).toBe('1.6T')
    expect(formatParamsB(1043)).toBe('1.043T')
    expect(formatParamsB(2800)).toBe('2.8T')
  })

  it('lists only the disclosed cells, each with an explanation', () => {
    expect(parameterFacts(model('deepseek-v3')).cells.map(c => [c.key, c.display])).toEqual([['total', '671B'], ['active', '37B']])
    expect(parameterFacts(model('deepseek-v41-flash')).cells.map(c => [c.key, c.display])).toEqual([['total', '552B'], ['prefillActive', '8B'], ['decodeActive', '16B'], ['lookup', '196B']])
    expect(parameterFacts(model('qwen4-35b-a3b')).cells.map(c => [c.key, c.display])).toEqual([['total', '35B'], ['active', '3B'], ['lookup', '20B'], ['predictionHead', '2B']])
    // No number on the model card → no cell, and no value inherited from the predecessor.
    for (const id of ['glm-52', 'glm-53', 'deepseek-v41-flash-1017', 'deepseek-v4-flash-vision-exp']) {
      const facts = parameterFacts(model(id))
      expect(facts.cells, id).toEqual([])
      expect(facts.ratios, id).toEqual([])
      expect(facts.note, id).toBeTruthy()
    }
    for (const m of ARCHITECTURE_MODELS) for (const c of parameterFacts(m).cells) { expect(c.explain).toMatch(/[一-鿿]/); expect(Number.isFinite(c.valueB)).toBe(true) }
  })

  it('gives an active / total ratio only when both numbers exist', () => {
    expect(parameterFacts(model('deepseek-v3')).ratios).toEqual([{ key: 'active', label: 'Active per token', partB: 37, totalB: 671, ratio: 37 / 671, display: '37B of 671B · 5.5%' }])
    expect(parameterFacts(model('deepseek-v41-flash')).ratios.map(r => r.display)).toEqual(['8B of 552B · 1.4%', '16B of 552B · 2.9%'])
    const dense = parameterFacts(model('llama3-70b'))
    expect(dense.dense).toBe(true)
    expect(dense.ratios[0].display).toBe('70B of 70B · 100%')
    expect(dense.cells.find(c => c.key === 'active')!.explain).toContain('Dense')
    expect(parameterFacts(model('deepseek-v3')).dense).toBe(false)
    for (const m of ARCHITECTURE_MODELS) for (const r of parameterFacts(m).ratios) { expect(r.ratio).toBeGreaterThan(0); expect(r.ratio).toBeLessThanOrEqual(1) }
  })

  it('carries variants and the authored note', () => {
    expect(parameterFacts(model('deepseek-v4-pro')).variants).toHaveLength(2)
    expect(parameterFacts(model('llama3-70b')).variants).toEqual([])
    expect(parameterFacts(model('qwen4-35b-a3b')).note).toContain('不相加')
  })
})

describe('compare rows', () => {
  const rows = compareRows([model('deepseek-v3'), model('deepseek-v32')])
  const get = (id: string, list = rows) => list.find(r => r.id === id)!

  it('has one row per axis plus release, parameters, context and licence, with one cell per model', () => {
    expect(rows.map(r => r.id)).toEqual(['released', 'parameters', 'context', 'topology', 'input', 'position', 'attention', 'residual', 'ffn', 'decoding', 'training', 'license'])
    for (const r of rows) expect(r.cells.map(c => c.modelId)).toEqual(['deepseek-v3', 'deepseek-v32'])
  })

  it('marks the rows and cells that differ', () => {
    expect(get('attention').differs).toBe(true)
    expect(get('attention').cells.map(c => c.differs)).toEqual([true, true])
    expect(get('attention').cells[1].terms).toEqual(['dsa', 'mla'])
    expect(get('position').differs).toBe(false)
    expect(get('position').cells.every(c => !c.differs)).toBe(true)
    expect(get('parameters').differs).toBe(false)
    expect(get('license').differs).toBe(true)
  })

  it('marks only the odd one out among three models', () => {
    const three = compareRows([model('glm-5'), model('glm-52'), model('qwen3-235b')])
    expect(get('attention', three).cells.map(c => c.differs)).toEqual([false, false, true])
    expect(get('decoding', three).cells.map(c => c.differs)).toEqual([false, false, true])
    expect(get('position', three).differs).toBe(false)
  })

  it('treats an undisclosed axis as its own value and carries classified terms', () => {
    const pair = compareRows([model('glm-45'), model('glm-5')])
    expect(get('decoding', pair).cells.map(c => [c.disclosed, c.text])).toEqual([[false, 'Not disclosed'], [true, 'MTP · Multi-token Prediction']])
    expect(get('decoding', pair).differs).toBe(true)
    expect(get('training', pair).differs).toBe(false)
    expect(get('attention', compareRows([model('qwen38-27b')])).cells[0].classified).toEqual(['gqa'])
    expect(compareRows([model('qwen38-27b')]).every(r => !r.differs)).toBe(true)
  })
})
