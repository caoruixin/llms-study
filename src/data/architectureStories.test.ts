import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, getArchitectureModel } from './architectureModels'
import { AXIS_DELTAS, MODEL_MAP_META, MODEL_STORIES } from './architectureStories'
import { TERMS } from './architectureTerms'
import { entryText, mentionedModels, numbersIn, withoutModelNames } from '../lib/evolution/catalogText'

const KINDS = ['successor', 'variant', 'new-base', 'refresh']

describe('model stories', () => {
  it('has a story, a map label and (with a predecessor) an edge kind for every model, and nothing for unknown ids', () => {
    const ids = ARCHITECTURE_MODELS.map(m => m.id).sort()
    expect(ARCHITECTURE_MODELS).toHaveLength(30)
    expect(Object.keys(MODEL_STORIES).sort()).toEqual(ids)
    expect(Object.keys(MODEL_MAP_META).sort()).toEqual(ids)
    for (const id of Object.keys(AXIS_DELTAS)) expect(ids).toContain(id)
    for (const m of ARCHITECTURE_MODELS) {
      expect(m.story, m.id).toBe(MODEL_STORIES[m.id])
      expect(m.mapLabel, m.id).toBe(MODEL_MAP_META[m.id].mapLabel)
      if (m.predecessorId) expect(KINDS, m.id).toContain(m.predecessorKind)
      else { expect(m.predecessorKind, m.id).toBeUndefined(); expect(MODEL_MAP_META[m.id].predecessorKind, m.id).toBeUndefined() }
    }
    expect(new Set(ARCHITECTURE_MODELS.map(m => `${m.vendorId}|${m.mapLabel}`)).size).toBe(30)
  })

  it('keeps each story short, in Chinese, and free of "first" claims and pricing', () => {
    for (const [id, story] of Object.entries(MODEL_STORIES)) {
      for (const [field, text] of Object.entries({ what: story.what, why: story.why, caveat: story.caveat ?? '' })) {
        if (field === 'caveat' && !text) continue
        expect(text, `${id}.${field}`).toMatch(/[一-鿿]/)
        expect(text.length, `${id}.${field} is too long`).toBeLessThanOrEqual(field === 'caveat' ? 70 : 150)
        expect(text, `${id}.${field}`).not.toMatch(/首创|首个|首次|第一个|first|价|售前|\$|¥/i)
        // No ranking / priority claim and no industry-history generalisation (QA round 1): a story speaks for its entry.
        expect(text, `${id}.${field}`).not.toMatch(/最早|最先|率先|领先|开创|业界|行业|常规做法|成为主流|成为默认|关键一步|又一个|里程碑|earliest/i)
      }
      for (const term of story.headline ?? []) {
        expect(TERMS[term], `${id}: headline ${term}`).toBeDefined()
        expect(getArchitectureModel(id)!.changes.some(c => c.disclosed && c.terms.includes(term)), `${id}: headline ${term} is not on the entry`).toBe(true)
      }
      expect((story.headline ?? []).length).toBeLessThanOrEqual(2)
    }
  })

  it('introduces no number that the model\'s own catalog entry does not state', () => {
    for (const m of ARCHITECTURE_MODELS) {
      const allowed = new Set(numbersIn(entryText(m)))
      const story = MODEL_STORIES[m.id]
      const text = withoutModelNames([story.what, story.why, story.caveat ?? ''].join(' '), ARCHITECTURE_MODELS)
      for (const n of numbersIn(text)) expect(allowed.has(n), `${m.id}: the story says ${n}, which is not in the entry`).toBe(true)
    }
  })

  it('mentions another catalog model only when it is the predecessor, a direct successor, or a same-vendor entry', () => {
    const mentions: Record<string, string[]> = {}
    for (const m of ARCHITECTURE_MODELS) {
      const story = MODEL_STORIES[m.id]
      const others = mentionedModels([story.what, story.why, story.caveat ?? ''].join(' '), ARCHITECTURE_MODELS).filter(o => o.id !== m.id)
      for (const other of others) {
        const related = other.id === m.predecessorId || other.predecessorId === m.id || other.vendorId === m.vendorId
        expect(related, `${m.id}: the story mentions ${other.name}, which is neither its baseline, its successor nor a same-vendor entry`).toBe(true)
      }
      if (others.length) mentions[m.id] = others.map(o => o.id)
    }
    // Reviewed cross-references (2026-12-07, QA round 1). Each is worded as a catalog relation or restates the entry's own evidence.
    expect(mentions).toEqual({
      'deepseek-v3': ['deepseek-v32'],
      'glm-45': ['glm-5'],
      'gemma4-26b': ['gemma4-31b'],
      'mistral-medium-35': ['mistral-small-4'],
      'kimi-k3': ['kimi-k2'],
      'glm-53': ['glm-52'],
      'glm-53-flash': ['glm-53'],
      'qwen38-27b': ['qwen35-397b'],
      'deepseek-v4-flash-vision-exp': ['deepseek-v4-pro'],
      'nemotron-35-super-vl': ['nemotron-3-super'],
      'deepseek-v41-flash-1017': ['deepseek-v41-flash'],
      'minimax-m31-flash': ['minimax-m3'],
      'kimi-k31-pro': ['kimi-k3'],
      'qwen4-35b-a3b': ['qwen38-flash-next'],
    })
    // The matcher reads whole tokens: "V3.2" is not the label "V3", "DeepSeek-V4.1-Flash" is not also "V4".
    expect(mentionedModels('约为 V3.2 的 10%', ARCHITECTURE_MODELS)).toEqual([])
    expect(mentionedModels('与 DeepSeek-V4.1-Flash 逐字节相同', ARCHITECTURE_MODELS).map(m => m.id)).toEqual(['deepseek-v41-flash'])
    expect(mentionedModels('在 V4-Flash 的架构上', ARCHITECTURE_MODELS).map(m => m.id)).toEqual(['deepseek-v4-pro'])
  })

  it('does not count the joined narrative as part of the entry text', () => {
    const m = getArchitectureModel('glm-53')!
    expect(entryText(m)).not.toContain(m.story!.what)
    expect(entryText(m)).not.toContain('前代条目只是没有单独打')
    expect(numbersIn('top-2,048 of 1.04T, 262,144 and V4.1')).toEqual(['2048', '1.04', '262144', '4.1'])
  })
})
