import { describe, expect, it } from 'vitest'
import { MECHANISMS } from '../../data/architectureTerms'
import type { MechanismId } from '../../data/architectureTypes'
import { DIM, LAYERS, TOKENS, WINDOW, buildAttentionTrace, isRecurrent, kvHeadCount, memoryLedger } from './engine'
import { LESSON_FAMILIES, familyOf } from './families'
import { GROWTH_PROBE, STATS_MECHANISMS, allMechanismStats, decayOf, mechanismStats, sortStats, statsLayers, statsOf } from './familyStats'

const rows = allMechanismStats()
const row = (id: MechanismId) => rows.find(item => item.id === id)!

describe('storage and reads at a glance', () => {
  it('covers each of the 13 mechanisms once, in family order', () => {
    expect(rows.map(item => item.id)).toEqual(LESSON_FAMILIES.flatMap(family => family.mechanisms))
    expect(rows).toHaveLength(13)
    expect([...rows.map(item => item.id)].sort()).toEqual([...MECHANISMS].sort())
    expect(STATS_MECHANISMS).toBe(MECHANISMS)
    for (const item of rows) {
      expect(item.family, item.id).toBe(familyOf(item.id).id)
      expect(item.tokens).toBe(TOKENS.length)
      expect(statsOf(item.id)).toBe(item)
      expect(mechanismStats(item.id)).toEqual(item)
    }
  })

  it('what is stored at the last token IS the engine\'s ledger: the trace\'s own objects and memoryLedger agree', () => {
    for (const id of MECHANISMS) {
      const trace = buildAttentionTrace(id)
      const last = trace.steps[trace.steps.length - 1]
      const stats = row(id)
      // The Lab's Memory ledger for the last token (stage ≥ Prepare Memory)…
      expect(stats.stored, id).toEqual({ elements: last.memory.elements, bytes: last.memory.bytes })
      expect(stats.stored.bytes, id).toBe(last.stageMemory[last.stageMemory.length - 1].bytes)
      // …and the closed-form ledger the State growth chart plots, for the same layers.
      const ledger = memoryLedger(id, TOKENS.length, 1, stats.layers)
      expect(stats.stored, id).toEqual({ elements: ledger.elements, bytes: ledger.bytes })
      expect(stats.layers, id).toBe(id === 'csa2' ? LAYERS : 1)
      expect(statsLayers(id)).toBe(stats.layers)
    }
  })

  it('growth per token is the ledger\'s own slope at long context, measured two independent ways', () => {
    for (const id of MECHANISMS) {
      const stats = row(id)
      const at = (length: number) => memoryLedger(id, length, 1, stats.layers)
      // Another probe point and a longer span give the same slope: growth is steady once every window is full.
      const slope = (at(4096 + 64).bytes - at(4096).bytes) / 64
      const elements = (at(4096 + 64).elements - at(4096).elements) / 64
      expect(stats.growth.bytesPerToken, id).toBe(slope)
      expect(stats.growth.elementsPerToken, id).toBe(elements)
      expect(stats.growth.bytesPerTokenPerLayer, id).toBe(slope / stats.layers)
      expect(stats.growth.bytesPerToken, id).toBe((at(GROWTH_PROBE.from + GROWTH_PROBE.span).bytes - at(GROWTH_PROBE.from).bytes) / GROWTH_PROBE.span)
      // Concurrency multiplies the whole ledger, so the per-request numbers are what the table shows.
      expect(memoryLedger(id, 512, 16, stats.layers).bytes).toBe(16 * at(512).bytes)
    }
  })

  it('says "fixed state" only for the state mechanisms and "window" only where the ledger stops growing', () => {
    for (const id of MECHANISMS) {
      const stats = row(id)
      const kind = stats.growth.kind
      if (isRecurrent(id)) {
        expect(kind, id).toBe('fixed-state')
        expect(stats.growth.bytesPerToken, id).toBe(0)
        // The same state at 1 token, at 8, and at a million: nothing is appended, ever.
        for (const length of [1, TOKENS.length, 1_000_000]) expect(memoryLedger(id, length, 1, 1).bytes, `${id} L=${length}`).toBe(stats.stored.bytes)
        expect(stats.reads).toEqual({ kind: 'state', states: 4 })
      } else if (stats.growth.bytesPerToken === 0) {
        expect(kind, id).toBe('window')
        expect(memoryLedger(id, 1_000_000, 1, 1).bytes, id).toBe(stats.stored.bytes)
      } else {
        expect(kind, id).toBe('per-token')
        expect(stats.growth.bytesPerToken, id).toBeGreaterThan(0)
      }
    }
    expect(rows.filter(item => item.growth.kind === 'fixed-state').map(item => item.id)).toEqual(['gdn', 'kda'])
    expect(rows.filter(item => item.growth.kind === 'window').map(item => item.id)).toEqual(['swa'])
  })

  it('reads per step are the entries the trace\'s heads actually select at the last token', () => {
    for (const id of MECHANISMS) {
      const last = buildAttentionTrace(id).steps[TOKENS.length - 1]
      const stats = row(id)
      if (last.structural) { expect(stats.reads, id).toEqual({ kind: 'structure' }); continue }
      if (isRecurrent(id)) { expect(last.heads.every(head => head.entries.length === 0), id).toBe(true); continue }
      const perHead = last.heads.map(head => head.entries.filter(entry => entry.selected).length)
      expect(stats.reads, id).toMatchObject({ kind: 'entries', perHead, min: Math.min(...perHead), max: Math.max(...perHead) })
      if (stats.reads.kind === 'entries') expect(stats.reads.summaries, id).toBe(last.heads[0].entries.filter(entry => entry.selected && entry.kind === 'summary').length)
    }
    expect(rows.filter(item => item.reads.kind === 'structure').map(item => item.id)).toEqual(['csa2'])
  })

  it('pins the reviewed table: bytes per new token (per layer set), total at t8, entries read by H0', () => {
    const table = rows.map(item => [item.id, item.growth.kind, item.growth.bytesPerToken, item.growth.elementsPerToken, item.stored.bytes, item.reads.kind === 'entries' ? item.reads.perHead.join('/') : item.reads.kind])
    expect(table).toEqual([
      ['mha', 'per-token', 64, 32, 512, '8/8/8/8'],
      ['mqa', 'per-token', 16, 8, 128, '8/8/8/8'],
      ['gqa', 'per-token', 32, 16, 256, '8/8/8/8'],
      ['mla', 'per-token', 8, 4, 64, '8/8/8/8'],
      ['swa', 'window', 0, 0, 96, '3/3/3/3'],
      ['dsa', 'per-token', 12, 6, 96, '2/2/2/2'],
      ['qsa', 'per-token', 33, 16.5, 264, '4/4/4/4'],
      ['msa', 'per-token', 36, 18, 288, '4/4/4/4'],
      ['csa', 'per-token', 6, 3, 88, '4/4/4/4'],
      ['hca', 'per-token', 2, 1, 40, '4/4/4/4'],
      ['csa2', 'per-token', 12, 6, 224, 'structure'],
      ['gdn', 'fixed-state', 0, 0, 256, 'state'],
      ['kda', 'fixed-state', 0, 0, 256, 'state'],
    ])
    expect(row('csa2').growth.bytesPerTokenPerLayer).toBe(3)
    // K/V sets per layer, as the engine keeps them — what the window family's note quotes for SWA (2 sets, not 4).
    for (const item of rows) expect(item.kvSets, item.id).toBe(isRecurrent(item.id) ? 0 : kvHeadCount(item.id))
    expect([row('mha').kvSets, row('gqa').kvSets, row('swa').kvSets, row('mqa').kvSets]).toEqual([4, 2, 2, 1])
    expect(row('swa').stored.elements).toBe(WINDOW * row('swa').kvSets * DIM * 2)
    expect(row('swa').stored.bytes).toBe(96)
    expect(row('csa').reads).toMatchObject({ summaries: 1 })
    expect(row('hca').reads).toMatchObject({ summaries: 1 })
  })

  it('backs what the family copy says about saving storage versus saving reads', () => {
    const grow = (id: MechanismId) => row(id).growth.bytesPerTokenPerLayer
    const reads = (id: MechanismId) => { const r = row(id).reads; return r.kind === 'entries' ? r.max : Number.NaN }
    // A · sharing K/V: fewer sets, fewer bytes; every visible token is still read.
    expect(grow('mqa')).toBeLessThan(grow('gqa'))
    expect(grow('gqa')).toBeLessThan(grow('mha'))
    for (const id of ['mha', 'mqa', 'gqa', 'mla'] as const) expect(reads(id), id).toBe(TOKENS.length)
    // B · a latent is smaller than even one shared K/V set, and still grows per token.
    expect(grow('mla')).toBeLessThan(grow('mqa'))
    // C · a window stops growing and reads at most the window.
    expect(grow('swa')).toBe(0)
    expect(reads('swa')).toBeLessThan(TOKENS.length)
    // D · sparse reads save compute, not storage: each stores MORE than the cache it builds on, and reads fewer.
    expect(grow('dsa')).toBeGreaterThan(grow('mla'))
    expect(grow('qsa')).toBeGreaterThan(grow('gqa'))
    expect(grow('msa')).toBeGreaterThan(grow('gqa'))
    for (const id of ['dsa', 'qsa', 'msa'] as const) expect(reads(id), id).toBeLessThan(TOKENS.length)
    // E · summaries still grow, only more slowly; sharing across layers is cheaper per layer again.
    expect(grow('hca')).toBeLessThan(grow('csa'))
    expect(grow('csa')).toBeLessThan(grow('mla'))
    expect(grow('hca')).toBeGreaterThan(0)
    expect(grow('csa2')).toBeLessThan(grow('mha'))
    // F · a state does not grow.
    expect(grow('gdn')).toBe(0)
    expect(grow('kda')).toBe(0)
  })
})

describe('sorting the table', () => {
  it('keeps the family order by default and never mutates its input', () => {
    const before = rows.map(item => item.id)
    expect(sortStats(rows, 'family').map(item => item.id)).toEqual(before)
    expect(sortStats([...rows].reverse(), 'family').map(item => item.id)).toEqual(before)
    sortStats(rows, 'growth'); sortStats(rows, 'reads')
    expect(rows.map(item => item.id)).toEqual(before)
  })

  it('sorts by storage per token and by reads per step, smallest first, family order on ties', () => {
    expect(sortStats(rows, 'growth').map(item => item.id)).toEqual(['swa', 'gdn', 'kda', 'hca', 'csa2', 'csa', 'mla', 'dsa', 'mqa', 'gqa', 'qsa', 'msa', 'mha'])
    expect(sortStats(rows, 'reads').map(item => item.id)).toEqual(['dsa', 'swa', 'qsa', 'msa', 'csa', 'hca', 'mha', 'mqa', 'gqa', 'mla', 'csa2', 'gdn', 'kda'])
    for (const by of ['growth', 'reads'] as const) expect(sortStats(rows, by)).toHaveLength(13)
  })
})

describe('decay of the state mechanisms', () => {
  it('reads the Lab trace\'s own α: one number for GDN, one per key channel for KDA', () => {
    expect(decayOf('gdn')).toEqual([0.8, 0.8, 0.8, 0.8])
    expect(decayOf('kda')).toEqual([1, 0.6, 0.9, 0.4])
    for (const id of MECHANISMS) if (!isRecurrent(id)) expect(decayOf(id), id).toBeNull()
  })
})
