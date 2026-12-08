import { describe, expect, it } from 'vitest'
import { MECHANISMS, TERMS } from '../../data/architectureTerms'
import { CAPTION_BASES, CAPTION_FAMILY, DIAGRAM_HINTS, EMPTY_STAGES, FIDELITY_COPY, MECHANISM_GROUPS, captionsOf } from '../../data/attentionCaptions'
import { ATTENTION_THEORY } from '../../data/attentionTheory'
import { PHASES, RECURRENT_STAGES, STAGES, TOKENS, buildAttentionTrace } from './engine'
import { buildSceneFrame } from './sceneGraph'
import { allowedNames, captionFor, emptyStageNote, foreignMechanisms, stageIsEmpty, stageNames } from './captions'

const stages = [0, 1, 2, 3, 4, 5]

describe('Lab stage captions', () => {
  it('has a caption for every mechanism × stage: 13 × 6', () => {
    expect(MECHANISMS).toHaveLength(13)
    let count = 0
    for (const id of MECHANISMS) {
      expect(captionsOf(id)).toHaveLength(PHASES)
      for (const stage of stages) {
        const caption = captionFor(id, stage)
        expect(caption.text.trim().length, `${id} stage ${stage}`).toBeGreaterThan(20)
        expect(caption.text, `${id} stage ${stage} is written in Chinese`).toMatch(/[一-鿿]/)
        expect(caption.title).toBe((id === 'gdn' || id === 'kda' ? RECURRENT_STAGES : STAGES)[stage])
        expect(caption.mechanism).toBe(id)
        expect(caption.family).toBe(CAPTION_FAMILY[id])
        count++
      }
    }
    expect(count).toBe(78)
  })

  it('no caption names a mechanism other than its own and its declared base', () => {
    for (const id of MECHANISMS) for (const stage of stages) {
      const caption = captionFor(id, stage)
      for (const text of [caption.text, caption.hint, caption.emptyNote]) expect(foreignMechanisms(id, text, MECHANISMS), `${id} stage ${stage}: ${text}`).toEqual([])
    }
    for (const variant of Object.values(DIAGRAM_HINTS)) for (const hint of variant) for (const id of MECHANISMS) expect(hint).not.toMatch(new RegExp(`(?<![A-Za-z0-9])${TERMS[id].short}(?![A-Za-z0-9])`))
  })

  it('a declared base is really used, and only by the mechanisms that build on it', () => {
    expect(CAPTION_BASES).toEqual({ dsa: ['mla'], qsa: ['gqa'], msa: ['gqa'] })
    for (const [id, bases] of Object.entries(CAPTION_BASES)) for (const base of bases!) {
      expect(captionsOf(id as 'dsa').join(' '), `${id} mentions ${base}`).toContain(TERMS[base].short)
    }
    expect(allowedNames('dsa')).toEqual(['dsa', 'mla'])
    expect(allowedNames('mha')).toEqual(['mha'])
  })

  it('finds foreign names as whole words only', () => {
    expect(foreignMechanisms('gqa', '和 MHA 一样', MECHANISMS)).toEqual(['mha'])
    expect(foreignMechanisms('csa2', 'CSA2 的 Reuse 层', MECHANISMS)).toEqual([])
    expect(foreignMechanisms('csa2', '和 CSA 不同', MECHANISMS)).toEqual(['csa'])
    expect(foreignMechanisms('csa', 'CSA2 的 Reuse 层', MECHANISMS)).toEqual(['csa2'])
    expect(foreignMechanisms('dsa', '和 MLA 相同', MECHANISMS)).toEqual([])
    expect(foreignMechanisms('qsa', '和 MLA 相同', MECHANISMS)).toEqual(['mla'])
  })

  it('every mechanism names itself somewhere in an empty-stage caption, so the note reads as about THIS mechanism', () => {
    for (const id of MECHANISMS) for (const stage of EMPTY_STAGES[id]) {
      expect(captionFor(id, stage).text).toContain(TERMS[id].short)
      expect(captionFor(id, stage).emptyNote).toBe(`Nothing to do here for ${TERMS[id].short} · 这一步对它是空的`)
      expect(emptyStageNote(id)).toContain(TERMS[id].short)
      expect(captionFor(id, stage).hint).toBe('')
    }
  })
})

describe('structure-only mechanisms', () => {
  // Sentences that explicitly deny a computation may name what is not computed; everything else may not.
  const DISCLAIMER = /(不计算也不显示|不计算|不显示|不给出|没有)[^。；！？]*/g
  const COMPUTED = /权重|weights?|scores?|分数|打分|数值|softmax|加权/i
  const structural = MECHANISMS.filter(id => buildAttentionTrace(id).fidelity === 'structure')

  it('are exactly the mechanisms drawn with the structural variant', () => {
    expect(structural).toEqual(['csa2'])
    for (const id of structural) for (let frame = 0; frame < TOKENS.length * PHASES; frame++) {
      const scene = buildSceneFrame(buildAttentionTrace(id), frame)
      expect(scene.variant).toBe('structural'); expect(scene.heads).toEqual([]); expect(scene.nodes.every(node => node.values === undefined)).toBe(true)
    }
  })

  it('no caption or diagram hint speaks of a score, a weight or a value as computed or shown', () => {
    for (const id of structural) for (const stage of stages) {
      const caption = captionFor(id, stage)
      for (const text of [caption.text, caption.hint]) expect(text.replace(DISCLAIMER, ''), `${id} stage ${stage}: ${text}`).not.toMatch(COMPUTED)
    }
    for (const hint of DIAGRAM_HINTS.structural) expect(hint.replace(DISCLAIMER, '')).not.toMatch(COMPUTED)
  })

  it('the check itself bites: the wording QA rejected fails it, the disclaimer passes', () => {
    expect('每一层按权重读取同一批条目的内容。'.replace(DISCLAIMER, '')).toMatch(COMPUTED)
    expect('每一层都用自己的主 Q 打分。'.replace(DISCLAIMER, '')).toMatch(COMPUTED)
    expect('这里只画读取关系，不计算也不显示权重和数值；Global KV 由各层共享。'.replace(DISCLAIMER, '')).not.toMatch(COMPUTED)
    expect('不计算也不显示权重。每一层按权重读取。'.replace(DISCLAIMER, '')).toMatch(COMPUTED)
  })

  it('says outright, in the stages where a numeric mechanism would show numbers, that none are computed', () => {
    for (const id of structural) for (const stage of [0, 3, 4, 5]) expect(captionFor(id, stage).text, `${id} stage ${stage}`).toMatch(/不计算/)
  })
})

describe('empty stages', () => {
  it.each(MECHANISMS)('%s: stageIsEmpty matches the frames whose scene draws and highlights nothing', id => {
    const trace = buildAttentionTrace(id)
    for (const stage of stages) {
      const frames = TOKENS.map((_, t) => buildSceneFrame(trace, t * PHASES + stage))
      const nothing = frames.every(frame => frame.edges.length === 0 && frame.nodes.every(node => !node.active))
      const anything = frames.every(frame => frame.edges.length > 0 || frame.nodes.some(node => node.active))
      // A stage is empty for all eight tokens or for none: there is no token-dependent case to special-case.
      expect(nothing || anything, `${id} stage ${stage} is uniform across tokens`).toBe(true)
      expect(stageIsEmpty(id, stage), `${id} stage ${stage}`).toBe(nothing)
      // "No edges" and "empty" coincide everywhere except CSA2 Project, where every layer's Main Q is highlighted
      // but nothing connects yet.
      const noEdges = frames.every(frame => frame.edges.length === 0)
      expect(noEdges).toBe(nothing || (id === 'csa2' && stage === 0))
    }
  })

  it('pins the list: only Route, only for the mechanisms without an indexer', () => {
    expect(MECHANISMS.filter(id => stageIsEmpty(id, 2))).toEqual(['mha', 'mqa', 'gqa', 'mla', 'swa', 'hca'])
    for (const id of MECHANISMS) for (const stage of [0, 1, 3, 4, 5]) expect(stageIsEmpty(id, stage)).toBe(false)
    expect(stageIsEmpty('gqa', -1)).toBe(false)
    expect(stageIsEmpty('gqa', 6)).toBe(false)
    expect(stageIsEmpty('gqa', 2.5)).toBe(false)
  })

  it('uses the recurrent stage names for the recurrent mechanisms only', () => {
    expect(stageNames('kda')).toBe(RECURRENT_STAGES)
    expect(stageNames('gdn')).toBe(RECURRENT_STAGES)
    expect(stageNames('gqa')).toBe(STAGES)
    expect(captionFor('kda', 2).title).toBe('Decay')
    expect(captionFor('gqa', 2).title).toBe('Route')
    expect(captionFor('gqa', 99).stage).toBe(0)
  })
})

describe('toolbar groups and fidelity copy', () => {
  it('lists every mechanism exactly once, simplest first', () => {
    const listed = MECHANISM_GROUPS.flatMap(group => group.members)
    expect([...listed].sort()).toEqual([...MECHANISMS].sort())
    expect(new Set(listed).size).toBe(listed.length)
    expect(listed[0]).toBe('mha')
    expect(listed.slice(-2)).toEqual(['gdn', 'kda'])
    for (const group of MECHANISM_GROUPS) { expect(group.label).toMatch(/^[A-Za-z]/); expect(group.chinese).toMatch(/[一-鿿]/) }
  })
  it('explains each fidelity badge', () => {
    expect(Object.keys(FIDELITY_COPY).sort()).toEqual(['numeric', 'structure', 'teaching'])
    for (const id of MECHANISMS) expect(FIDELITY_COPY[buildAttentionTrace(id).fidelity].chinese.length).toBeGreaterThan(10)
  })
  it('keeps the audited theory records untouched: one per mechanism, with an equation', () => {
    for (const id of MECHANISMS) expect(ATTENTION_THEORY[id].equation.length).toBeGreaterThan(20)
  })
})
