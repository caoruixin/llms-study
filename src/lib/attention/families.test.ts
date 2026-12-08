import { describe, expect, it } from 'vitest'
import { MECHANISMS } from '../../data/architectureTerms'
import type { MechanismId } from '../../data/architectureTypes'
import { CAPTION_BASES, CAPTION_FAMILY, EMPTY_STAGES, MECHANISM_GROUPS, type CaptionFamily } from '../../data/attentionCaptions'
import { STORY_BEATS } from '../../data/evolutionStoryline'
import { evolutionReturn, evolutionReturnLink, paramsForTab } from '../architectureUrl'
import { stageIsEmpty } from './captions'
import { LAST_FRAME, PHASES, TOKENS, frameFromUrl, isLatent, kvHeadCount, memoryLedger } from './engine'
import { BASELINE_MECHANISM, FAMILY_BASES, FAMILY_CHAPTER, FAMILY_IDS, FAMILY_LAB_STAGE, LESSON_FAMILIES, explainTarget, familyHref, familyLabFrame, familyOf, familyStep, familyTableRows, getFamily, isFamilyId, type FamilyId } from './families'
import { readLessonState } from './lessonSteps'
import { labHref, resolveAttentionRoute } from './routeState'
import { buildSceneFrame } from './sceneGraph'
import { buildAttentionTrace } from './engine'

const queryOf = (href: string) => new URLSearchParams(href.slice(href.indexOf('?') + 1))

describe('lesson families', () => {
  it('puts every one of the 13 mechanisms in exactly one family', () => {
    const members = LESSON_FAMILIES.flatMap(family => family.mechanisms)
    expect(members).toHaveLength(13)
    expect(new Set(members).size).toBe(13)
    expect([...members].sort()).toEqual([...MECHANISMS].sort())
    for (const id of MECHANISMS) {
      expect(LESSON_FAMILIES.filter(family => family.mechanisms.includes(id)), id).toHaveLength(1)
      expect(familyOf(id).mechanisms).toContain(id)
    }
    expect(() => familyOf('nope' as MechanismId)).toThrow()
  })

  it('has six families, in teaching order, lettered A–F', () => {
    expect(LESSON_FAMILIES.map(family => family.id)).toEqual([...FAMILY_IDS])
    expect(FAMILY_IDS).toEqual(['share', 'latent', 'window', 'sparse', 'summaries', 'state'])
    expect(LESSON_FAMILIES.map(family => family.letter).join('')).toBe('ABCDEF')
    expect(LESSON_FAMILIES.map(family => [family.id, ...family.mechanisms])).toEqual([
      ['share', 'mha', 'mqa', 'gqa'],
      ['latent', 'mla'],
      ['window', 'swa'],
      ['sparse', 'dsa', 'qsa', 'msa'],
      ['summaries', 'csa', 'hca', 'csa2'],
      ['state', 'gdn', 'kda'],
    ])
    for (const id of FAMILY_IDS) { expect(getFamily(id).id).toBe(id); expect(isFamilyId(id)).toBe(true) }
    expect(isFamilyId('overview')).toBe(false)
    expect(isFamilyId(null)).toBe(false)
  })

  it('is the Lab\'s own caption grouping: one lesson family per caption family, with the same members', () => {
    const byCaption = new Map<CaptionFamily, MechanismId[]>()
    for (const id of MECHANISMS) byCaption.set(CAPTION_FAMILY[id], [...(byCaption.get(CAPTION_FAMILY[id]) ?? []), id])
    expect(LESSON_FAMILIES).toHaveLength(byCaption.size)
    expect(new Set(LESSON_FAMILIES.map(family => family.captionFamily)).size).toBe(LESSON_FAMILIES.length)
    for (const family of LESSON_FAMILIES) {
      expect([...family.mechanisms].sort(), family.id).toEqual([...byCaption.get(family.captionFamily)!].sort())
      for (const id of family.mechanisms) expect(CAPTION_FAMILY[id], id).toBe(family.captionFamily)
    }
  })

  it('agrees with the Lab toolbar: every toolbar group falls inside one lesson family', () => {
    for (const group of MECHANISM_GROUPS) expect(new Set(group.members.map(id => familyOf(id).id)).size, group.id).toBe(1)
    // The share family is the toolbar's baseline plus its sharing group; summaries is "summaries" plus "layers".
    const groupsOf = (id: FamilyId) => MECHANISM_GROUPS.filter(group => familyOf(group.members[0]).id === id).map(group => group.id)
    expect(groupsOf('share')).toEqual(['baseline', 'share'])
    expect(groupsOf('summaries')).toEqual(['summaries', 'layers'])
    for (const id of ['latent', 'window', 'sparse', 'state'] as const) expect(groupsOf(id), id).toHaveLength(1)
  })

  it('starts the share family with the chapter-1 baseline and gives every family a default mechanism of its own', () => {
    expect(BASELINE_MECHANISM).toBe('mha')
    expect(getFamily('share').mechanisms[0]).toBe('mha')
    for (const family of LESSON_FAMILIES) {
      expect(family.mechanisms, family.id).toContain(family.defaultMechanism)
      expect(family.defaultMechanism, family.id).not.toBe(BASELINE_MECHANISM)
    }
    expect(LESSON_FAMILIES.filter(family => family.numbers === 'recomputed').map(family => family.id)).toEqual(['share', 'window', 'sparse'])
  })
})

describe('links into a family step', () => {
  it('builds a Guide link to the family step, with the mechanism as `m` and the source kept', () => {
    expect(FAMILY_CHAPTER).toBe(3)
    expect(familyHref('gqa')).toBe('/architecture?tab=attention&lesson=3&step=2&m=gqa')
    expect(familyHref('mha')).toBe('/architecture?tab=attention&lesson=3&step=2&m=mha')
    expect(familyHref('csa2', { from: 'deepseek-v41-flash' })).toBe('/architecture?tab=attention&lesson=3&step=6&m=csa2&from=deepseek-v41-flash')
    expect(familyHref('kda', { from: 'kimi-k3' })).toBe('/architecture?tab=attention&lesson=3&step=7&m=kda&from=kimi-k3')
  })

  it('carries the evolution state to return to, and the way back is that exact state', () => {
    // The state the reader is in when they follow "Explain": a beat, a compare selection, the list view.
    const origin = new URLSearchParams('tab=evolution&model=deepseek-v41-flash&models=deepseek-v41-flash%2Cdeepseek-v4-pro&evo=list&beat=shared-history')
    const back = evolutionReturn(origin)
    const href = familyHref('csa2', { from: 'deepseek-v41-flash', back })
    expect(href).toBe('/architecture?tab=attention&lesson=3&step=6&m=csa2&from=deepseek-v41-flash&back=model%3Ddeepseek-v41-flash%26models%3Ddeepseek-v41-flash%252Cdeepseek-v4-pro%26evo%3Dlist%26beat%3Dshared-history')
    const params = queryOf(href)
    // Still a Guide link on the right step: the evolution params inside `back` are a value, not params.
    expect(resolveAttentionRoute(params).mode).toBe('guide')
    expect(readLessonState(params)).toMatchObject({ lesson: 3, step: 6, m: 'csa2' })
    for (const key of ['model', 'models', 'evo', 'beat', 'mechanism']) expect(params.has(key), key).toBe(false)
    expect(paramsForTab(params, 'attention').toString()).toBe(params.toString())
    // What the family step's "← Back to <model>" builds from the URL — also after a reload, since it is all in the URL.
    expect(evolutionReturnLink(params.get('back'), params.get('from'))).toBe(`/architecture?${origin.toString()}`)
    // A link without a carried state (hand-written, or from before `back` existed) opens the model's dossier.
    expect(evolutionReturnLink(queryOf(familyHref('csa2', { from: 'deepseek-v41-flash' })).get('back'), 'deepseek-v41-flash')).toBe('/architecture?tab=evolution&model=deepseek-v41-flash')
    expect(familyHref('csa2', { from: 'deepseek-v41-flash', back: '' })).toBe('/architecture?tab=attention&lesson=3&step=6&m=csa2&from=deepseek-v41-flash')
  })

  it('every mechanism\'s link opens the Guide on its own family step with that mechanism selected', () => {
    for (const id of MECHANISMS) {
      const params = queryOf(familyHref(id, { from: 'kimi-k3' }))
      expect(resolveAttentionRoute(params), id).toEqual({ mode: 'guide', reason: 'lesson', explicit: false })
      expect(params.has('mechanism'), id).toBe(false)
      expect(params.has('model'), id).toBe(false)
      expect(params.get('from')).toBe('kimi-k3')
      const state = readLessonState(params)
      expect(state.lesson).toBe(3)
      expect(state.step, id).toBe(familyStep(familyOf(id).id))
      expect(state.m, id).toBe(id)
      // The link is already in the tab's canonical order: a tab round trip does not reshuffle it.
      expect(paramsForTab(params, 'attention').toString()).toBe(params.toString())
    }
  })

  it('a storyline beat is explained by the family of the mechanism it introduces', () => {
    const targets = STORY_BEATS.map(beat => [beat.id, explainTarget(beat.lab)])
    expect(targets).toEqual([
      ['baseline', 'gqa'],
      ['moe', null],
      ['kv-compress', 'mla'],
      ['sparse-read', 'dsa'],
      ['shared-history', 'hca'],
      ['fixed-state', 'kda'],
      ['beyond-attention', null],
    ])
    const families = STORY_BEATS.flatMap(beat => { const target = explainTarget(beat.lab); return target ? [[beat.id, familyOf(target).id]] : [] })
    expect(families).toEqual([['baseline', 'share'], ['kv-compress', 'latent'], ['sparse-read', 'sparse'], ['shared-history', 'summaries'], ['fixed-state', 'state']])
    // The beat's mechanisms (terms) that are Lab mechanisms all belong to that same family, or to the family the
    // beat builds on — never to a later one. Sparse reads and shared history are separate beats and separate families.
    expect(familyOf('csa').id).not.toBe(familyOf('dsa').id)
    expect(explainTarget(undefined)).toBeNull()
    expect(explainTarget({ mechanism: 'gdn' })).toBe('gdn')
  })
})

describe('the cache a sparse-read mechanism is built on', () => {
  it('is what the Lab captions name and what the engine implements', () => {
    expect(FAMILY_BASES).toEqual({ dsa: 'mla', qsa: 'gqa', msa: 'gqa' })
    // The same pairs the Lab's captions are allowed to name ("和 MLA 一样…").
    expect(Object.fromEntries(Object.entries(FAMILY_BASES).map(([id, base]) => [id, [base]]))).toEqual(CAPTION_BASES)
    // Only sparse-read mechanisms have a base, and each base belongs to an earlier family.
    for (const [id, base] of Object.entries(FAMILY_BASES) as [MechanismId, MechanismId][]) {
      expect(familyOf(id).id, id).toBe('sparse')
      expect(FAMILY_IDS.indexOf(familyOf(base).id), id).toBeLessThan(FAMILY_IDS.indexOf('sparse'))
    }
    // Engine: DSA keeps a latent cache like MLA; QSA and MSA keep grouped K/V like GQA.
    expect(isLatent('dsa')).toBe(true)
    expect(isLatent('mla')).toBe(true)
    for (const id of ['qsa', 'msa'] as const) { expect(isLatent(id), id).toBe(false); expect(kvHeadCount(id), id).toBe(kvHeadCount('gqa')) }
  })

  it('stores exactly its base\'s cache plus an index: never less than the base', () => {
    for (const [id, base] of Object.entries(FAMILY_BASES) as [MechanismId, MechanismId][]) for (const length of [1, 8, 64, 1024]) {
      const own = memoryLedger(id, length, 1, 1), under = memoryLedger(base, length, 1, 1)
      const part = (ledger: typeof own, kind: string) => ledger.parts.find(item => item.id === kind)?.bytes ?? 0
      // The main cache is byte for byte the base's…
      expect(part(own, 'kv'), `${id} L=${length}`).toBe(under.bytes)
      // …and everything on top of it is the Indexer K.
      expect(own.bytes - under.bytes, `${id} L=${length}`).toBe(part(own, 'index'))
      expect(part(own, 'index'), `${id} L=${length}`).toBeGreaterThan(0)
      // Sparse reading saves no storage against its base, yet all three are below plain MHA.
      expect(own.bytes).toBeGreaterThan(under.bytes)
      expect(own.bytes).toBeLessThan(memoryLedger('mha', length, 1, 1).bytes)
    }
  })

  it('puts each base next to the mechanisms built on it in the family\'s storage table', () => {
    expect(familyTableRows('sparse')).toEqual(['mha', 'mla', 'dsa', 'gqa', 'qsa', 'msa'])
    expect(familyTableRows('share')).toEqual(['mha', 'mqa', 'gqa'])
    expect(familyTableRows('latent')).toEqual(['mha', 'mla'])
    expect(familyTableRows('window')).toEqual(['mha', 'swa'])
    expect(familyTableRows('summaries')).toEqual(['mha', 'csa', 'hca', 'csa2'])
    expect(familyTableRows('state')).toEqual(['mha', 'gdn', 'kda'])
    for (const id of FAMILY_IDS) {
      const rows = familyTableRows(id)
      expect(new Set(rows).size, id).toBe(rows.length)
      expect(rows[0]).toBe(BASELINE_MECHANISM)
      for (const member of getFamily(id).mechanisms) expect(rows, id).toContain(member)
    }
  })
})

describe('"Open in the Lab" frames', () => {
  it('restates the Lab trace\'s size and lands on the last token', () => {
    for (const id of MECHANISMS) {
      const frame = familyLabFrame(id)
      expect(frame, id).toBe((TOKENS.length - 1) * PHASES + FAMILY_LAB_STAGE[id].stage)
      expect(frame).toBeGreaterThanOrEqual(0)
      expect(frame).toBeLessThanOrEqual(LAST_FRAME)
      expect(Math.floor(frame / PHASES), id).toBe(TOKENS.length - 1)
      // The Lab reads the frame back exactly as written.
      expect(frameFromUrl(String(frame), '2', id), id).toBe(frame)
      expect(labHref(id, { frame })).toBe(`/architecture?tab=attention&mode=lab&mechanism=${id}&trace=2&frame=${frame}`)
    }
  })

  it('never lands on a stage that is empty for that mechanism: the scene has something to show there', () => {
    for (const id of MECHANISMS) {
      const { stage, why } = FAMILY_LAB_STAGE[id]
      expect(EMPTY_STAGES[id], id).not.toContain(stage)
      expect(stageIsEmpty(id, stage), id).toBe(false)
      expect(why.length, id).toBeGreaterThan(4)
      const scene = buildSceneFrame(buildAttentionTrace(id), familyLabFrame(id))
      expect(scene.edges.length + scene.nodes.filter(node => node.active).length, id).toBeGreaterThan(0)
    }
    expect(Object.keys(FAMILY_LAB_STAGE).sort()).toEqual([...MECHANISMS].sort())
    // The stage shows the family's own idea: where sparse mechanisms select, where state mechanisms write.
    expect(MECHANISMS.map(id => `${id}:${FAMILY_LAB_STAGE[id].stage}`).join(' ')).toBe('mha:3 mqa:3 gqa:3 mla:3 dsa:2 qsa:2 msa:2 swa:1 csa:1 hca:1 gdn:4 kda:4 csa2:2')
  })
})
