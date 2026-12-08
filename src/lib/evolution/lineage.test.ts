import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS } from '../../data/architectureModels'
import { lineageOf } from './lineage'

const of = (id: string) => lineageOf(id, ARCHITECTURE_MODELS)
const ids = (id: string) => of(id).chain.map(s => s.id)
const kinds = (id: string) => of(id).chain.map(s => s.kind)

describe('lineage', () => {
  it('walks the DeepSeek line from the root to its end, whichever model on it is asked for', () => {
    const line = ['deepseek-v3', 'deepseek-v32', 'deepseek-v4-pro', 'deepseek-v41-flash', 'deepseek-v41-flash-1017']
    for (const id of line) {
      expect(ids(id), id).toEqual(line)
      expect(of(id).chain.filter(s => s.current).map(s => s.id)).toEqual([id])
    }
    expect(kinds('deepseek-v41-flash')).toEqual([undefined, 'successor', 'successor', 'successor', 'refresh'])
  })

  it('branches at V4: the main line follows the successor, the variant is listed beside it', () => {
    expect(of('deepseek-v3').branches).toEqual([{ fromId: 'deepseek-v4-pro', steps: [{ id: 'deepseek-v4-flash-vision-exp', kind: 'variant' }] }])
    // Asked for the variant itself, the chain runs through it and the main line becomes the branch.
    expect(ids('deepseek-v4-flash-vision-exp')).toEqual(['deepseek-v3', 'deepseek-v32', 'deepseek-v4-pro', 'deepseek-v4-flash-vision-exp'])
    expect(kinds('deepseek-v4-flash-vision-exp')).toEqual([undefined, 'successor', 'successor', 'variant'])
    expect(of('deepseek-v4-flash-vision-exp').branches).toEqual([{ fromId: 'deepseek-v4-pro', steps: [{ id: 'deepseek-v41-flash', kind: 'successor' }] }])
  })

  it('branches at Qwen3.5: with no true successor the line follows the branch that continues', () => {
    expect(ids('qwen3-235b')).toEqual(['qwen3-235b', 'qwen35-397b', 'qwen38-flash-next', 'qwen4-35b-a3b'])
    expect(kinds('qwen3-235b')).toEqual([undefined, 'successor', 'new-base', 'variant'])
    expect(of('qwen35-397b').branches).toEqual([{ fromId: 'qwen35-397b', steps: [{ id: 'qwen38-27b', kind: 'variant' }] }])
    expect(ids('qwen38-27b')).toEqual(['qwen3-235b', 'qwen35-397b', 'qwen38-27b'])
    expect(of('qwen38-27b').branches).toEqual([{ fromId: 'qwen35-397b', steps: [{ id: 'qwen38-flash-next', kind: 'new-base' }] }])
  })

  it('handles a root, a leaf and the other families', () => {
    expect(ids('glm-45')).toEqual(['glm-45', 'glm-5', 'glm-52', 'glm-53', 'glm-53-flash'])
    expect(kinds('glm-45')).toEqual([undefined, 'successor', 'successor', 'refresh', 'new-base'])
    expect(of('glm-45').chain[0].current).toBe(true)
    expect(ids('glm-53-flash')).toEqual(ids('glm-45'))
    expect(of('glm-53-flash').chain[4].current).toBe(true)
    expect(of('glm-45').branches).toEqual([])
    expect(ids('kimi-k31-pro')).toEqual(['kimi-k2', 'kimi-k3', 'kimi-k31-pro'])
    expect(ids('minimax-m3')).toEqual(['minimax-m3', 'minimax-m31-flash'])
    expect(ids('nemotron-35-super-vl')).toEqual(['nemotron-3-super', 'nemotron-35-super-vl'])
  })

  it('returns a single step for a model with no predecessor and no successor, and nothing for an unknown id', () => {
    for (const id of ['llama3-70b', 'mistral-large-4', 'mistral-small-4', 'gemma4-12b']) expect(of(id), id).toEqual({ chain: [{ id, kind: undefined, current: true }], branches: [] })
    expect(of('nope')).toEqual({ chain: [], branches: [] })
  })

  it('covers every model exactly once per chain, with every step linked to the previous one', () => {
    for (const m of ARCHITECTURE_MODELS) {
      const { chain, branches } = of(m.id)
      expect(new Set(chain.map(s => s.id)).size).toBe(chain.length)
      expect(chain.filter(s => s.current)).toHaveLength(1)
      chain.forEach((step, i) => { if (i > 0) expect(ARCHITECTURE_MODELS.find(x => x.id === step.id)!.predecessorId).toBe(chain[i - 1].id) })
      for (const branch of branches) for (const step of branch.steps) {
        expect(ARCHITECTURE_MODELS.find(x => x.id === step.id)!.predecessorId).toBe(branch.fromId)
        expect(chain.some(s => s.id === step.id)).toBe(false)
      }
    }
  })
})
