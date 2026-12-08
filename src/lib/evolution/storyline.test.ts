import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, getArchitectureModel } from '../../data/architectureModels'
import { TERMS, isMechanism } from '../../data/architectureTerms'
import { STORY_BEATS, STORY_NOTE } from '../../data/evolutionStoryline'
import { entryText, numbersIn, withoutModelNames } from './catalogText'
import { adjacentBeat, beatRoles, beatsForModel, getBeat, resolveBeat } from './storyline'

describe('storyline beats', () => {
  it('has seven uniquely named beats in the agreed order', () => {
    expect(STORY_BEATS.map(b => b.id)).toEqual(['baseline', 'moe', 'kv-compress', 'sparse-read', 'shared-history', 'fixed-state', 'beyond-attention'])
    expect(STORY_NOTE).toContain('不是因果证明')
    for (const beat of STORY_BEATS) {
      expect(beat.english).toMatch(/^[A-Za-z]/)
      for (const text of [beat.title, beat.problem, beat.idea, beat.tradeoff]) expect(text).toMatch(/[一-鿿]/)
      for (const text of [beat.problem, beat.idea, beat.tradeoff]) expect(text, beat.id).not.toMatch(/首创|首个|首次|第一个|first/i)
    }
  })

  it('references only real models, terms and lab mechanisms', () => {
    for (const beat of STORY_BEATS) {
      expect(new Set(beat.exemplarIds).size).toBe(beat.exemplarIds.length)
      for (const id of beat.exemplarIds) expect(getArchitectureModel(id), `${beat.id}: ${id}`).toBeDefined()
      for (const term of beat.terms) expect(TERMS[term], `${beat.id}: ${term}`).toBeDefined()
      expect(beat.exemplarIds, `${beat.id}: startId`).toContain(beat.startId)
      if (beat.lab) { expect(isMechanism(beat.lab.mechanism)).toBe(true); if (beat.lab.compare) expect(isMechanism(beat.lab.compare)).toBe(true) }
    }
  })

  it('resolves every beat to at least two models, exemplars first and never duplicated as matches', () => {
    for (const beat of STORY_BEATS) {
      const { exemplars, matches } = resolveBeat(beat)
      expect(exemplars.map(m => m.id)).toEqual(beat.exemplarIds)
      expect(exemplars.length + matches.length, beat.id).toBeGreaterThanOrEqual(2)
      for (const m of matches) { expect(beat.exemplarIds).not.toContain(m.id); expect(m.changes.some(c => c.terms.some(t => beat.terms.includes(t)))).toBe(true) }
      const roles = beatRoles(beat)
      expect([...roles.values()].filter(r => r === 'exemplar')).toHaveLength(beat.exemplarIds.length)
      expect(roles.size).toBe(exemplars.length + matches.length)
    }
  })

  it('curates exemplars that actually show the beat (each lists a beat term, or is named in the beat text)', () => {
    for (const beat of STORY_BEATS) for (const id of beat.exemplarIds) {
      const m = getArchitectureModel(id)!
      const listsTerm = m.changes.some(c => c.disclosed && c.terms.some(t => beat.terms.includes(t)))
      const named = [beat.problem, beat.idea, beat.tradeoff].join(' ').includes(m.mapLabel ?? m.name) || [beat.problem, beat.idea, beat.tradeoff].join(' ').includes(m.name)
      expect(listsTerm || named, `${beat.id}: ${id}`).toBe(true)
    }
  })

  it('uses no number that none of its exemplar entries states', () => {
    for (const beat of STORY_BEATS) {
      const allowed = new Set(resolveBeat(beat).exemplars.flatMap(m => numbersIn(entryText(m))))
      const text = withoutModelNames([beat.problem, beat.idea, beat.tradeoff].join(' '), ARCHITECTURE_MODELS)
      for (const n of numbersIn(text)) expect(allowed.has(n), `${beat.id}: ${n} is not stated by any exemplar entry`).toBe(true)
    }
  })

  it('maps models back to their beats and steps through the rail', () => {
    expect(beatsForModel('deepseek-v3').map(b => b.id)).toEqual(['moe', 'kv-compress'])
    expect(beatsForModel('no-such-model')).toEqual([])
    expect(getBeat('moe')?.english).toBe('MoE becomes the default')
    expect(getBeat('nope')).toBeUndefined()
    expect(adjacentBeat(null, 1)).toBe('baseline')
    expect(adjacentBeat(null, -1)).toBeNull()
    expect(adjacentBeat('baseline', -1)).toBeNull()
    expect(adjacentBeat('baseline', 1)).toBe('moe')
    expect(adjacentBeat('beyond-attention', 1)).toBeNull()
  })
})
