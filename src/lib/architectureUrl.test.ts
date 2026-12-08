import { describe, expect, it } from 'vitest'
import { PHASES, TOKENS, TRACE_VERSION, frameFromUrl } from './attention/engine'
import { LESSON_LAB_LINK } from './attention/lessonSteps'
import { ARCHITECTURE_TABS, DEFAULT_EVOLUTION_STATE, LAB_LINK_FRAME, LAB_LINK_TRACE, MAX_COMPARE, TAB_PARAMS, attentionLabLink, evolutionLink, evolutionParams, paramsForTab, readEvolutionState, tabFromParams, type ArchitectureTab, type EvolutionState } from './architectureUrl'

const q = (query: string) => new URLSearchParams(query)
const out = (query: string, tab: ArchitectureTab, remembered?: string) => paramsForTab(q(query), tab, remembered === undefined ? undefined : q(remembered)).toString()

describe('architecture tab URL params', () => {
  it('declares which params each tab owns, with no param owned twice', () => {
    expect(Object.keys(TAB_PARAMS).sort()).toEqual([...ARCHITECTURE_TABS].sort())
    expect(TAB_PARAMS.evolution).toEqual(['model', 'models', 'evo', 'cmp', 'beat', 'vendor', 'feature'])
    expect(TAB_PARAMS.attention).toEqual(['mode', 'lesson', 'step', 'q', 'h', 'mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2', 'from'])
    expect(TAB_PARAMS.transformer).toEqual([])
    expect(TAB_PARAMS.pricing).toEqual([])
    const all = Object.values(TAB_PARAMS).flat()
    expect(new Set(all).size).toBe(all.length)
    expect(all).not.toContain('tab')
  })

  it.each<[string, string, ArchitectureTab, string]>([
    ['evolution → attention drops model / models', 'tab=evolution&model=kimi-k3&models=kimi-k3,glm-53', 'attention', 'tab=attention'],
    ['attention → evolution drops mechanism / trace / frame / from', 'tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45&from=kimi-k3', 'evolution', 'tab=evolution'],
    ['attention → evolution drops view / head / head2 too', 'tab=attention&mechanism=mha&view=2d&head=3&head2=1', 'evolution', 'tab=evolution'],
    ['a leaked model param does not survive on the attention tab', 'tab=attention&mechanism=csa2&model=deepseek-v41-flash', 'attention', 'tab=attention&mechanism=csa2'],
    ['the target tab keeps every param it owns', 'tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46&view=2d&head=1&head2=2&from=qwen38-flash-next', 'attention', 'tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46&view=2d&head=1&head2=2&from=qwen38-flash-next'],
    ['evolution keeps model and models', 'tab=evolution&models=a%2Cb&model=a', 'evolution', 'tab=evolution&model=a&models=a%2Cb'],
    ['transformer owns nothing', 'tab=evolution&model=a&frame=3', 'transformer', 'tab=transformer'],
    ['pricing owns nothing', 'tab=attention&mechanism=gqa&frame=3', 'pricing', 'tab=pricing'],
    ['tab is set even when it was absent', '', 'evolution', 'tab=evolution'],
    ['an unknown tab value is replaced', 'tab=nonsense&model=a', 'evolution', 'tab=evolution&model=a'],
    ['params owned by no tab are dropped', 'tab=evolution&model=a&utm_source=x', 'evolution', 'tab=evolution&model=a'],
    ['empty values are dropped', 'tab=evolution&model=&models=', 'evolution', 'tab=evolution'],
    ['attention keeps the Guide params: mode, lesson, step, q, h', 'tab=attention&h=2&q=3&step=5&lesson=1&mode=guide', 'attention', 'tab=attention&mode=guide&lesson=1&step=5&q=3&h=2'],
    ['attention keeps mode=lab ahead of the Lab params', 'tab=attention&mechanism=kda&trace=2&frame=45&mode=lab', 'attention', 'tab=attention&mode=lab&mechanism=kda&trace=2&frame=45'],
    ['attention → evolution drops the Guide params', 'tab=attention&mode=guide&lesson=1&step=5&q=3&h=2', 'evolution', 'tab=evolution'],
    ['attention → transformer drops the Guide params', 'tab=attention&lesson=1&step=7&h=3', 'transformer', 'tab=transformer'],
    ['evolution → attention does not invent Guide params', 'tab=evolution&model=kimi-k3&beat=moe', 'attention', 'tab=attention'],
  ])('%s', (_name, query, tab, expected) => { expect(out(query, tab)).toBe(expected) })

  it('always sets tab, for every source and target tab', () => {
    for (const from of ARCHITECTURE_TABS) for (const to of ARCHITECTURE_TABS) {
      const result = paramsForTab(q(`tab=${from}&model=m&models=m,n&evo=list&cmp=1&beat=moe&vendor=qwen&feature=gdn&mode=lab&lesson=1&step=3&q=2&h=1&mechanism=gqa&compare=mla&trace=2&frame=7&view=2d&head=1&head2=2&from=m`), to)
      expect(result.get('tab')).toBe(to)
      expect([...result.keys()].filter(k => k !== 'tab').sort()).toEqual([...TAB_PARAMS[to]].sort())
    }
  })

  it('restores a tab from its remembered params, and lets the current URL win', () => {
    expect(out('tab=attention&mechanism=gqa&frame=45', 'evolution', 'tab=evolution&model=kimi-k3&models=kimi-k3,glm-53')).toBe('tab=evolution&model=kimi-k3&models=kimi-k3%2Cglm-53')
    expect(out('tab=evolution&model=glm-53', 'attention', 'tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46')).toBe('tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46')
    // Memory never re-introduces a param the target tab does not own.
    expect(out('tab=attention', 'evolution', 'tab=evolution&model=a&mechanism=gqa&from=a')).toBe('tab=evolution&model=a')
    // An explicit value in the URL beats the remembered one.
    expect(out('tab=evolution&mechanism=mla', 'attention', 'tab=attention&mechanism=gqa&frame=45')).toBe('tab=attention&mechanism=mla&frame=45')
    expect(out('tab=evolution', 'attention', '')).toBe('tab=attention')
    // The lesson step survives a trip to another tab and back.
    expect(out('tab=evolution&model=glm-53', 'attention', 'tab=attention&lesson=1&step=4&q=3')).toBe('tab=attention&lesson=1&step=4&q=3')
    expect(out('tab=pricing', 'attention', 'tab=attention&mode=lab&trace=2&frame=0')).toBe('tab=attention&mode=lab&trace=2&frame=0')
  })

  it('switching away and back round-trips a tab state', () => {
    const evolution = q('tab=evolution&model=qwen38-flash-next&models=qwen38-flash-next,kimi-k3')
    const memory = paramsForTab(evolution, 'evolution')
    const attention = paramsForTab(evolution, 'attention')
    expect(attention.toString()).toBe('tab=attention')
    expect(paramsForTab(attention, 'evolution', memory).toString()).toBe(evolution.toString())
  })

  it('does not mutate its inputs', () => {
    const current = q('tab=evolution&model=a&utm=1'), remembered = q('tab=attention&mechanism=gqa')
    paramsForTab(current, 'attention', remembered)
    expect(current.toString()).toBe('tab=evolution&model=a&utm=1')
    expect(remembered.toString()).toBe('tab=attention&mechanism=gqa')
  })

  it('reads the active tab with a default', () => {
    expect(tabFromParams(q('tab=attention&mechanism=gqa'))).toBe('attention')
    expect(tabFromParams(q(''))).toBe('transformer')
    expect(tabFromParams(q('tab=nope'))).toBe('transformer')
  })
})

describe('evolution tab state', () => {
  const known = { models: ['a', 'b', 'c', 'd', 'deepseek-v41-flash', 'qwen38-flash-next'], beats: ['baseline', 'moe'], vendors: ['qwen', 'zai'], features: ['gdn', 'dsa'] }
  const read = (query: string) => readEvolutionState(q(query), known)
  const state = (patch: Partial<EvolutionState>): EvolutionState => ({ ...DEFAULT_EVOLUTION_STATE, ...patch })

  it.each<[string, string, Partial<EvolutionState>]>([
    ['the bare tab is the map with nothing selected', 'tab=evolution', {}],
    ['legacy: model alone selects it on the map', 'tab=evolution&model=deepseek-v41-flash', { model: 'deepseek-v41-flash' }],
    ['legacy: two models open the list with the comparison sheet', 'tab=evolution&models=deepseek-v41-flash,qwen38-flash-next', { view: 'list', compare: ['deepseek-v41-flash', 'qwen38-flash-next'], compareOpen: true }],
    ['legacy: three models, plus a selected one', 'tab=evolution&model=a&models=a,b,c', { view: 'list', model: 'a', compare: ['a', 'b', 'c'], compareOpen: true }],
    ['legacy: a single compared model is a pick, not a comparison', 'tab=evolution&models=a', { compare: ['a'] }],
    ['explicit list view', 'tab=evolution&evo=list', { view: 'list' }],
    ['explicit map view keeps two picks without opening the sheet', 'tab=evolution&evo=map&models=a,b', { compare: ['a', 'b'] }],
    ['explicit list view with picks stays closed until cmp=1', 'tab=evolution&evo=list&models=a,b', { view: 'list', compare: ['a', 'b'] }],
    ['cmp=1 opens the sheet', 'tab=evolution&evo=list&models=a,b&cmp=1', { view: 'list', compare: ['a', 'b'], compareOpen: true }],
    ['cmp=1 on the map view too', 'tab=evolution&evo=map&models=a,b&cmp=1', { compare: ['a', 'b'], compareOpen: true }],
    ['cmp=1 needs two models', 'tab=evolution&evo=list&models=a&cmp=1', { view: 'list', compare: ['a'] }],
    ['cmp accepts only "1"', 'tab=evolution&evo=list&models=a,b&cmp=true', { view: 'list', compare: ['a', 'b'] }],
    ['beat, vendor and feature', 'tab=evolution&evo=list&beat=moe&vendor=qwen&feature=gdn', { view: 'list', beat: 'moe', vendor: 'qwen', feature: 'gdn' }],
    ['unknown ids are ignored', 'tab=evolution&model=nope&models=a,nope,zzz&beat=nope&vendor=nope&feature=nope', { compare: ['a'] }],
    ['unknown ids do not make a legacy comparison', 'tab=evolution&models=nope,a,alsonope', { compare: ['a'] }],
    ['an unknown evo value falls back to the legacy rules', 'tab=evolution&evo=grid&models=a,b', { view: 'list', compare: ['a', 'b'], compareOpen: true }],
    ['duplicates collapse and the list is capped', 'tab=evolution&evo=map&models=a,a,b,c,d', { compare: ['a', 'b', 'c'] }],
    ['empty values mean nothing', 'tab=evolution&model=&models=&evo=&cmp=&beat=', {}],
    ['whitespace around ids is tolerated', 'tab=evolution&evo=map&models=a,%20b', { compare: ['a', 'b'] }],
  ])('%s', (_name, query, expected) => { expect(read(query)).toEqual(state(expected)) })

  it('caps the comparison at MAX_COMPARE', () => { expect(MAX_COMPARE).toBe(3) })

  it.each<[string, Partial<EvolutionState>, string]>([
    ['default state', {}, 'tab=evolution'],
    ['a selected model keeps the legacy short form', { model: 'a' }, 'tab=evolution&model=a'],
    ['one pick needs no evo', { compare: ['a'] }, 'tab=evolution&models=a'],
    ['two picks on the map are disambiguated with evo=map', { compare: ['a', 'b'] }, 'tab=evolution&models=a%2Cb&evo=map'],
    ['the list view is always explicit', { view: 'list' }, 'tab=evolution&evo=list'],
    ['an open sheet', { view: 'list', compare: ['a', 'b'], compareOpen: true }, 'tab=evolution&models=a%2Cb&evo=list&cmp=1'],
    ['an "open" sheet without two models is not written', { view: 'list', compare: ['a'], compareOpen: true }, 'tab=evolution&models=a&evo=list'],
    ['everything', { view: 'list', model: 'a', compare: ['a', 'b', 'c'], compareOpen: true, beat: 'moe', vendor: 'qwen', feature: 'gdn' }, 'tab=evolution&model=a&models=a%2Cb%2Cc&evo=list&cmp=1&beat=moe&vendor=qwen&feature=gdn'],
    ['a beat on the map', { beat: 'baseline', model: 'b' }, 'tab=evolution&model=b&beat=baseline'],
  ])('writes %s', (_name, patch, expected) => {
    expect(evolutionParams(state(patch)).toString()).toBe(expected)
    expect(evolutionLink(patch)).toBe(`/architecture?${expected}`)
  })

  it('round-trips every state it can write', () => {
    const views = ['map', 'list'] as const
    for (const view of views) for (const model of [null, 'a']) for (const compare of [[], ['a'], ['a', 'b'], ['a', 'b', 'c']]) for (const open of [false, true]) for (const beat of [null, 'moe']) for (const vendor of [null, 'zai']) for (const feature of [null, 'dsa']) {
      const s = state({ view, model, compare, compareOpen: open && compare.length >= 2, beat, vendor, feature })
      expect(readEvolutionState(evolutionParams(s), known), JSON.stringify(s)).toEqual(s)
    }
  })

  it('writes its params in the order paramsForTab keeps them, so a tab round trip is a no-op', () => {
    const s = state({ view: 'list', model: 'a', compare: ['a', 'b'], compareOpen: true, beat: 'moe', vendor: 'qwen', feature: 'gdn' })
    const written = evolutionParams(s)
    expect([...written.keys()]).toEqual(['tab', ...TAB_PARAMS.evolution])
    expect(paramsForTab(written, 'evolution').toString()).toBe(written.toString())
    // Leaving for the attention tab and coming back restores the view and the beat from memory.
    const memory = paramsForTab(written, 'evolution')
    const away = paramsForTab(written, 'attention')
    expect(away.toString()).toBe('tab=attention')
    expect(readEvolutionState(paramsForTab(away, 'evolution', memory), known)).toEqual(s)
  })

  it('does not mutate the params it reads', () => {
    const params = q('tab=evolution&models=a,b&utm=1')
    readEvolutionState(params, known)
    expect(params.toString()).toBe('tab=evolution&models=a%2Cb&utm=1')
  })

  it('builds attention-lab links with an explicit mechanism, a non-trivial frame and a source, and never a model param', () => {
    expect(attentionLabLink('csa2', { from: 'deepseek-v41-flash' })).toBe('/architecture?tab=attention&mechanism=csa2&trace=2&frame=45&from=deepseek-v41-flash')
    expect(attentionLabLink('gqa', { compare: 'mla', from: 'beat:kv-compress' })).toBe('/architecture?tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45&from=beat%3Akv-compress')
    expect(attentionLabLink('mha')).toBe('/architecture?tab=attention&mechanism=mha&trace=2&frame=45')
    expect(attentionLabLink('mha', { from: 'a' })).not.toContain('model=')
    // The frame is restated in architectureUrl.ts; it must be the engine's trace version and a frame the Lab resolves as given.
    expect(LAB_LINK_TRACE).toBe(TRACE_VERSION)
    expect(frameFromUrl(String(LAB_LINK_FRAME), LAB_LINK_TRACE, 'mha')).toBe(LAB_LINK_FRAME)
    expect(LAB_LINK_FRAME).toBe(LESSON_LAB_LINK.frame)
    expect(LAB_LINK_FRAME % PHASES).toBe(3) // the fourth stage: Score (Predict for the recurrent mechanisms)
    expect(Math.floor(LAB_LINK_FRAME / PHASES)).toBe(TOKENS.length - 1) // the last token: the whole sentence is in the cache
    // The key order is the tab's canonical order, so a tab round trip does not reshuffle the link.
    expect(paramsForTab(q(attentionLabLink('gqa', { compare: 'mla', from: 'a' }).split('?')[1]), 'attention').toString()).toBe(attentionLabLink('gqa', { compare: 'mla', from: 'a' }).split('?')[1])
  })
})

