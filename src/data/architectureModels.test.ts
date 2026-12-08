import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, CATALOG_VERIFIED_ON, CATALOG_VERSION, LEGACY_UNMAPPED, UNPROFILED_RELEASES, getArchitectureModel, modelSearchText, parameterLabel } from './architectureModels'
import { WEIGHT_REVISIONS } from './architectureRevisions'
import { ARCHITECTURE_AXES } from './architectureTypes'
import { TERMS, isMechanism } from './architectureTerms'
import { FAMILIES, VENDORS, isFamily, vendorOfFamily } from './architectureVendors'
import { MODELS } from './models'
const HF = 'https://huggingface.co/'
const repoOf = (weightsUrl: string) => weightsUrl.slice(HF.length)
const DATE = /^20\d{2}-\d{2}(-\d{2})?$/
describe('Versioned architecture catalog', () => {
  it('preserves references to legacy calculators without adding unsupported models', () => { for (const m of MODELS) expect(ARCHITECTURE_MODELS.some(a => a.legacyModelId === m.id)).toBe(true); expect(MODELS.some(m => m.id === 'deepseek-v41-flash')).toBe(false) })
  it('has unique IDs, valid dates and newest-first ordering', () => { expect(new Set(ARCHITECTURE_MODELS.map(m => m.id)).size).toBe(ARCHITECTURE_MODELS.length); ARCHITECTURE_MODELS.forEach((m, i) => { expect(m.released).toMatch(DATE); expect(m.verifiedOn).toMatch(/^20\d{2}-\d{2}-\d{2}$/); expect(m.verifiedOn <= CATALOG_VERIFIED_ON).toBe(true); expect(m.released <= m.verifiedOn).toBe(true); if (i) expect(m.released <= ARCHITECTURE_MODELS[i - 1].released).toBe(true) }) })
  it('requires source-backed axes and source-backed conditioned evidence', () => { for (const m of ARCHITECTURE_MODELS) { expect(m.changes.map(c => c.axis)).toEqual(ARCHITECTURE_AXES.map(a => a.id)); expect(m.weightsUrl).toMatch(/^https:\/\/huggingface.co\//); expect(m.license.length).toBeGreaterThan(2); expect(m.evidence.length).toBeLessThanOrEqual(3); for (const c of m.changes) { if (c.disclosed) expect(c.sourceIds.length).toBeGreaterThan(0); c.sourceIds.forEach(id => expect(m.sources.some(s => s.id === id)).toBe(true)); c.terms.forEach(t => expect(TERMS[t]).toBeDefined()) } for (const e of m.evidence) { expect(m.sources.some(s => s.id === e.sourceId)).toBe(true); expect(e.conditions.length).toBeGreaterThan(15); expect(e.baseline.length).toBeGreaterThan(0); expect(Number.isFinite(e.value)).toBe(true) } m.mechanisms.forEach(id => expect(isMechanism(id)).toBe(true)) } })
  it('compares within family by default', () => { for (const m of ARCHITECTURE_MODELS) if (m.predecessorId) expect(ARCHITECTURE_MODELS.find(p => p.id === m.predecessorId)!.family).toBe(m.family) })
  it('separates phase activation, lookup and prediction heads', () => { const v = ARCHITECTURE_MODELS.find(m => m.id === 'deepseek-v41-flash')!, q = ARCHITECTURE_MODELS.find(m => m.id === 'qwen38-flash-next')!; expect(v.parameters.activeB).toBeNull(); expect(parameterLabel(v)).toContain('Prefill 8B / Decode 16B'); expect(v.parameters.lookupB).toBe(196); expect(q.parameters.lookupB).toBe(51); expect(q.parameters.predictionHeadB).toBe(4) })
  it('indexes English names, Chinese explanations and architecture terms', () => { const q = ARCHITECTURE_MODELS.find(m => m.id === 'qwen38-flash-next')!; expect(modelSearchText(q)).toContain('gated deltanet'); expect(modelSearchText(q)).toContain('查表'); expect(ARCHITECTURE_MODELS.find(m => m.id === 'llama3-70b')!.context).toBe('8K') })
  it('keeps a per-entry verification date: the 2026-09-12 snapshot is not re-dated by a later pass', () => {
    expect(CATALOG_VERSION.startsWith(CATALOG_VERIFIED_ON)).toBe(true)
    expect(ARCHITECTURE_MODELS.some(m => m.verifiedOn === CATALOG_VERIFIED_ON)).toBe(true)
    expect(ARCHITECTURE_MODELS.filter(m => m.verifiedOn === '2026-09-12')).toHaveLength(22)
    // A source is dated by the pass that read it, so it can never be newer or older than its profile.
    for (const m of ARCHITECTURE_MODELS) for (const s of m.sources) expect(s.verifiedOn, `${m.id} · ${s.id}`).toBe(m.verifiedOn)
  })
  it('never produces an undefined weights link and pins every repository to a 40-hex revision', () => {
    for (const m of ARCHITECTURE_MODELS) {
      expect(m.weightsUrl).not.toContain('undefined')
      expect(m.weightsUrl).toMatch(/^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+$/)
      const pinned = WEIGHT_REVISIONS[repoOf(m.weightsUrl)]
      expect(pinned, `${m.id}: ${repoOf(m.weightsUrl)} is missing from WEIGHT_REVISIONS`).toBeDefined()
      expect(pinned.revision).toMatch(/^[0-9a-f]{40}$/)
      expect(pinned.weightFiles).toBeGreaterThan(0)
      expect(pinned.verifiedOn).toBe(m.verifiedOn)
      expect(m.weightsRevision).toBe(pinned.revision)
      // Model-card / config / LICENSE links inside the weights repository are pinned to that revision, never to `main`.
      for (const s of m.sources) if (s.url.startsWith(`${m.weightsUrl}/`)) expect(s.url, `${m.id} · ${s.id}`).toContain(`/blob/${pinned.revision}/`)
    }
    for (const [repo, pinned] of Object.entries(WEIGHT_REVISIONS)) { expect(repo).toMatch(/^[\w.-]+\/[\w.-]+$/); expect(pinned.revision).toMatch(/^[0-9a-f]{40}$/); expect(pinned.verifiedOn <= CATALOG_VERIFIED_ON).toBe(true) }
  })
  it('maps every legacy calculator model explicitly instead of guessing a family or repository', () => {
    expect(LEGACY_UNMAPPED).toEqual([])
    expect(ARCHITECTURE_MODELS.filter(m => m.legacyModelId)).toHaveLength(MODELS.length)
  })
  it('resolves every predecessor to an earlier profile of the same family', () => {
    for (const m of ARCHITECTURE_MODELS) {
      if (!m.predecessorId) continue
      const p = getArchitectureModel(m.predecessorId)
      expect(p, `${m.id} → ${m.predecessorId}`).toBeDefined()
      expect(p!.id).not.toBe(m.id)
      expect(p!.family).toBe(m.family)
      expect(p!.released <= m.released, `${m.id} is older than its predecessor`).toBe(true)
      const seen = new Set([m.id]); for (let x = p; x; x = getArchitectureModel(x.predecessorId ?? null)) { expect(seen.has(x.id), `predecessor cycle at ${x.id}`).toBe(false); seen.add(x.id) }
    }
  })
  it('derives the vendor from the family, with one display name per vendor', () => {
    const names = new Map<string, Set<string>>()
    for (const m of ARCHITECTURE_MODELS) {
      expect(isFamily(m.family), `${m.id}: family ${m.family}`).toBe(true)
      expect(m.vendorId).toBe(FAMILIES[m.family].vendor)
      expect(VENDORS.some(v => v.id === m.vendorId)).toBe(true)
      expect(m.vendor).toBe(vendorOfFamily(m.family).name)
      expect(vendorOfFamily(m.family).organizations).toContain(repoOf(m.weightsUrl).split('/')[0])
      names.set(m.vendorId, (names.get(m.vendorId) ?? new Set()).add(m.vendor))
    }
    for (const [id, set] of names) expect([...set], `vendor ${id}`).toHaveLength(1)
    expect(new Set([...names.values()].map(set => [...set][0])).size).toBe(names.size)
    const shown = [...new Set(ARCHITECTURE_MODELS.map(m => m.vendor))]
    expect(shown.filter(v => /qwen/i.test(v))).toEqual(['Qwen'])
    expect(shown.filter(v => /z\.ai/i.test(v))).toEqual(['Z.ai'])
    expect(modelSearchText(getArchitectureModel('glm-52')!)).toContain('智谱')
    expect(modelSearchText(getArchitectureModel('qwen3-235b')!)).toContain('阿里')
  })
  it('keeps an authored release note and only falls back to the generic ones', () => {
    const generic = '按官方发布月份记录；不将仓库创建或最后更新日期当作发布日。'
    expect(getArchitectureModel('qwen4-35b-a3b')!.released).toBe('2026-12')
    expect(getArchitectureModel('qwen4-35b-a3b')!.releaseNote).toContain('2026-12-03')
    expect(getArchitectureModel('kimi-k31-pro')!.releaseNote).toContain('by Nov 4, 2026')
    expect(getArchitectureModel('qwen38-27b')!.releaseNote).toBe(generic)
    expect(getArchitectureModel('kimi-k3')!.releaseNote).toBe('首次公布 2026-07-16；完整权重 2026-07-27。')
    expect(getArchitectureModel('deepseek-v41-flash-1017')!.releaseNote).toBeUndefined()
  })
  it('adds the 2026-12-07 profiles through the same gate: licence, dated release source, three source-backed axes', () => {
    const added = ARCHITECTURE_MODELS.filter(m => m.verifiedOn === '2026-12-07')
    expect(added.map(m => m.id).sort()).toEqual(['deepseek-v4-flash-vision-exp', 'deepseek-v41-flash-1017', 'kimi-k31-pro', 'minimax-m31-flash', 'mistral-large-4', 'nemotron-35-super-vl', 'qwen38-27b', 'qwen4-35b-a3b'])
    expect(ARCHITECTURE_MODELS).toHaveLength(30)
    for (const m of added) {
      expect(m.changes.filter(c => c.disclosed).length, `${m.id}: disclosed axes`).toBeGreaterThanOrEqual(3)
      expect(m.sources.some(s => s.id === 'card' && s.url.includes('/README.md'))).toBe(true)
      expect(m.sources.some(s => s.id === 'config' && s.url.endsWith('/config.json'))).toBe(true)
      expect(m.legacyModelId).toBeUndefined()
      for (const c of m.changes) if (!c.disclosed) { expect(c.label).toBe('Not disclosed'); expect(c.sourceIds).toEqual([]) }
    }
  })
  it('records only the parameter figures a source states for that accounting', () => {
    const q4 = getArchitectureModel('qwen4-35b-a3b')!.parameters
    expect(q4).toMatchObject({ backboneB: 35, activeB: 3, lookupB: 20, predictionHeadB: 2 })
    // Same-architecture refreshes whose card lists no sizes stay undisclosed rather than inheriting numbers.
    for (const id of ['deepseek-v41-flash-1017', 'deepseek-v4-flash-vision-exp']) { const p = getArchitectureModel(id)!.parameters; expect(p.backboneB).toBeNull(); expect(p.activeB).toBeNull(); expect(p.lookupB).toBeUndefined(); expect(p.note).toBeTruthy() }
    expect(getArchitectureModel('kimi-k31-pro')!.mechanisms).toEqual(['kda', 'dsa'])
    expect(getArchitectureModel('minimax-m31-flash')!.parameters).toMatchObject(getArchitectureModel('minimax-m3')!.parameters)
  })
  it('puts every mechanism on a sourced attention axis', () => {
    for (const m of ARCHITECTURE_MODELS) {
      const attention = m.changes.find(c => c.axis === 'attention')!
      // A mechanism chip may only exist if the attention axis carries that term and cites a source of this profile.
      for (const id of m.mechanisms) expect(attention.terms, `${m.id}: ${id} is not on the attention axis`).toContain(id)
      if (attention.terms.some(t => isMechanism(t))) {
        expect(attention.disclosed, m.id).toBe(true)
        expect(attention.sourceIds.length, `${m.id}: attention axis cites no source`).toBeGreaterThan(0)
        for (const id of attention.sourceIds) expect(m.sources.some(s => s.id === id), `${m.id}: unknown source ${id}`).toBe(true)
      }
    }
  })
  it('discloses every taxonomy term that is our classification rather than the vendor wording', () => {
    const DISCLOSURE = '本目录的分类'
    for (const m of ARCHITECTURE_MODELS) for (const c of m.changes) {
      const where = `${m.id} · ${c.axis}`
      if (c.classified === undefined) { expect(c.explanation, `${where}: disclosure without classified terms`).not.toContain(DISCLOSURE); continue }
      expect(c.classified.length, where).toBeGreaterThan(0)
      for (const t of c.classified) expect(c.terms, `${where}: ${t}`).toContain(t)
      expect(c.explanation, `${where}: classified terms need the one-sentence disclosure`).toContain(DISCLOSURE)
      expect(c.sourceIds.length, where).toBeGreaterThan(0)
      // A classification that leans on a predecessor must cite that predecessor's card AND config, pinned to a recorded revision.
      if (c.sourceIds.some(id => id.startsWith('predecessor'))) {
        expect(m.predecessorId, where).toBeDefined()
        for (const id of ['predecessor', 'predecessor-config']) {
          expect(c.sourceIds, where).toContain(id)
          const url = m.sources.find(s => s.id === id)!.url, match = url.match(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/blob\/([0-9a-f]{40})\//)
          expect(match, `${where}: ${id} is not pinned`).not.toBeNull()
          expect(WEIGHT_REVISIONS[match![1]]?.revision).toBe(match![2])
          expect(match![1]).not.toBe(repoOf(m.weightsUrl))
        }
      }
    }
    // Reviewed on 2026-12-07 against each pinned README / config / reference code / report: which mechanism names on the
    // attention axis are classifications. Vendor-stated names (MSA, QSA, GDN, KDA, Gated DSA, DSA for Mistral Large 4,
    // sliding window for the two DeepSeek entries) are deliberately absent. Change this table only with a new source read.
    const reviewed: Record<string, string[]> = {
      'deepseek-v41-flash-1017': ['csa2'], 'deepseek-v4-flash-vision-exp': ['csa', 'hca'], 'mistral-large-4': ['mla'], 'qwen38-27b': ['gqa'], 'nemotron-35-super-vl': ['gqa'],
      'qwen4-35b-a3b': [], 'minimax-m31-flash': [], 'kimi-k31-pro': [],
    }
    const added = ARCHITECTURE_MODELS.filter(m => m.verifiedOn >= '2026-12-07')
    expect(added.map(m => m.id).sort()).toEqual(Object.keys(reviewed).sort())
    for (const m of added) expect(m.changes.find(c => c.axis === 'attention')!.classified ?? [], m.id).toEqual(reviewed[m.id])
    // The label leads with the vendor's wording: a classified abbreviation never appears in the label itself.
    for (const m of added) { const a = m.changes.find(c => c.axis === 'attention')!; for (const t of a.classified ?? []) expect(a.label, `${m.id}: label names classified ${t}`).not.toMatch(new RegExp(`\\b${TERMS[t].short}\\b`)) }
  })
  it('lists unprofiled releases with a reason and an official link, and never duplicates a profile', () => {
    for (const r of UNPROFILED_RELEASES) {
      expect(isFamily(r.family)).toBe(true); expect(r.released).toMatch(DATE); expect(r.weightsUrl.startsWith(HF)).toBe(true); expect(r.weightsUrl).not.toContain('undefined')
      expect(r.reason.length).toBeGreaterThan(10); expect(r.verifiedOn <= CATALOG_VERIFIED_ON).toBe(true)
      expect(ARCHITECTURE_MODELS.some(m => m.weightsUrl === r.weightsUrl)).toBe(false)
    }
  })

})
