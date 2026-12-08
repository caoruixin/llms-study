import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_TABS, TAB_PARAMS, paramsForTab, tabFromParams, type ArchitectureTab } from './architectureUrl'

const q = (query: string) => new URLSearchParams(query)
const out = (query: string, tab: ArchitectureTab, remembered?: string) => paramsForTab(q(query), tab, remembered === undefined ? undefined : q(remembered)).toString()

describe('architecture tab URL params', () => {
  it('declares which params each tab owns, with no param owned twice', () => {
    expect(Object.keys(TAB_PARAMS).sort()).toEqual([...ARCHITECTURE_TABS].sort())
    expect(TAB_PARAMS.evolution).toEqual(['model', 'models'])
    expect(TAB_PARAMS.attention).toEqual(['mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2', 'from'])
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
  ])('%s', (_name, query, tab, expected) => { expect(out(query, tab)).toBe(expected) })

  it('always sets tab, for every source and target tab', () => {
    for (const from of ARCHITECTURE_TABS) for (const to of ARCHITECTURE_TABS) {
      const result = paramsForTab(q(`tab=${from}&model=m&models=m,n&mechanism=gqa&compare=mla&trace=2&frame=7&view=2d&head=1&head2=2&from=m`), to)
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
