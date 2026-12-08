import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, CLASSIC_BASELINE, GENERIC_IMPLICATIONS, getArchitectureModel, specificImplication } from '../../data/architectureModels'
import { AXIS_DELTAS } from '../../data/architectureStories'
import { ARCHITECTURE_AXES, type ArchitectureModel } from '../../data/architectureTypes'
import { CLASSIC_SAME_LABELS, FIRST_SEEN_UNRELIABLE, MAX_HEADLINE, defaultBaselineKind, diffAxes, diffModel, hasArchitectureChange, headlineBadges, headlineTerms, summarizeDiff, termFirstSeen, type AxisDiff, type BaselineKind } from './axisDiff'

const model = (id: string) => getArchitectureModel(id)!
const format = (rows: AxisDiff[]) => rows.map(r => `${r.axis}=${r.status}${r.introducedTerms.map(t => ` +${t}`).join('')}${r.removedTerms.map(t => ` -${t}`).join('')}`).join(' | ')
const row = (id: string, axis: string, kind?: BaselineKind) => diffModel(model(id), kind).find(r => r.axis === axis)!

// Reviewed on 2026-12-07 against the text of both entries of every edge: model, baseline, edge kind, map badges, then the
// eight axes as `axis=status +introduced -no-longer-listed`. `-term` means the baseline lists the term and this entry
// does not list it on any axis; it is not proof that the mechanism was removed. Change a row only after re-reading
// both entries.
const PREDECESSOR_EDGES: [id: string, baseline: string, kind: string, badges: string, axes: string][] = [
  ['deepseek-v32', 'deepseek-v3', 'successor', '+DSA',
    'topology=same | input=same | position=same | attention=new +dsa | residual=same | ffn=same | decoding=same | training=changed'],
  ['qwen35-397b', 'qwen3-235b', 'successor', '+GDN +Vision',
    'topology=changed | input=new | position=same | attention=new +gdn | residual=same | ffn=same | decoding=new +mtp | training=undisclosed'],
  ['glm-5', 'glm-45', 'successor', '+DSA',
    'topology=same | input=same | position=same | attention=new +dsa -gqa | residual=same | ffn=same | decoding=no-baseline | training=undisclosed'],
  ['deepseek-v4-pro', 'deepseek-v32', 'successor', '+CSA +HCA',
    'topology=same | input=same | position=same | attention=new +csa +hca +swa -dsa -mla | residual=new +mhc | ffn=same | decoding=same | training=changed'],
  ['glm-52', 'glm-5', 'successor', '~IndexShare',
    'topology=same | input=same | position=same | attention=changed | residual=same | ffn=same | decoding=same | training=undisclosed'],
  ['kimi-k3', 'kimi-k2', 'successor', '+KDA +AttnRes',
    'topology=new +kda | input=new | position=new +kda | attention=new +kda | residual=new +attnres | ffn=changed | decoding=undisclosed | training=changed'],
  ['qwen38-flash-next', 'qwen35-397b', 'new-base', '+QSA +GR',
    'topology=new +qsa | input=new +ngram | position=same | attention=new +qsa -gqa | residual=new +gr | ffn=same | decoding=same | training=no-baseline'],
  ['qwen38-27b', 'qwen35-397b', 'variant', '~Dense FFN',
    'topology=same | input=same | position=same | attention=same | residual=undisclosed | ffn=changed -moe | decoding=same | training=undisclosed'],
  ['glm-53-flash', 'glm-53', 'new-base', '+State +mHC',
    'topology=new +state | input=new | position=same | attention=new +state | residual=new +mhc | ffn=same | decoding=changed -mtp | training=changed'],
  ['glm-53', 'glm-52', 'refresh', '',
    'topology=same | input=same | position=same | attention=same | residual=same | ffn=same | decoding=same | training=changed'],
  ['deepseek-v4-flash-vision-exp', 'deepseek-v4-pro', 'variant', '+Vision +DSpark',
    'topology=same | input=new | position=same | attention=same | residual=same | ffn=same | decoding=new +dspark -mtp | training=changed'],
  ['deepseek-v41-flash', 'deepseek-v4-pro', 'successor', '+CED +CSA2',
    'topology=new +ced +kv-sharing | input=new +engram | position=same | attention=new +csa2 -csa -hca | residual=changed | ffn=same | decoding=new +dspark -mtp | training=changed'],
  ['nemotron-35-super-vl', 'nemotron-3-super', 'successor', '+Vision',
    'topology=same | input=new | position=undisclosed | attention=same | residual=undisclosed | ffn=same | decoding=same | training=changed'],
  ['deepseek-v41-flash-1017', 'deepseek-v41-flash', 'refresh', '',
    'topology=same | input=same | position=same | attention=same | residual=same | ffn=same | decoding=same | training=changed'],
  ['minimax-m31-flash', 'minimax-m3', 'successor', '~MSA all layers +DSpark',
    'topology=same | input=same | position=no-baseline | attention=changed | residual=undisclosed | ffn=same | decoding=new +dspark | training=no-baseline'],
  ['kimi-k31-pro', 'kimi-k3', 'successor', '+DSA +Indexer',
    'topology=new +dsa -mla | input=same | position=undisclosed | attention=new +dsa +indexer -mla | residual=same | ffn=same | decoding=undisclosed | training=changed'],
  ['qwen4-35b-a3b', 'qwen38-flash-next', 'variant', '',
    'topology=same | input=same | position=same | attention=same | residual=same | ffn=same | decoding=same | training=undisclosed'],
]

// Every model against the Classic Transformer teaching baseline (the default baseline of the 13 models that have no
// predecessor, and the alternative baseline of the other 17). Training is never compared with the classic placeholder.
const CLASSIC_ROWS: [id: string, axes: string][] = [
  ['llama3-70b',
    'topology=same | input=same | position=new +rope | attention=new +gqa -mha | residual=changed | ffn=changed | decoding=same | training=no-baseline'],
  ['deepseek-v3',
    'topology=same | input=same | position=new +rope | attention=new +mla -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['qwen3-235b',
    'topology=same | input=same | position=new +rope | attention=new +gqa -mha | residual=changed | ffn=new +moe | decoding=same | training=undisclosed'],
  ['kimi-k2',
    'topology=same | input=same | position=new +rope | attention=new +mla -mha | residual=changed | ffn=new +moe | decoding=undisclosed | training=no-baseline'],
  ['glm-45',
    'topology=same | input=same | position=new +rope | attention=new +gqa -mha | residual=changed | ffn=new +moe | decoding=undisclosed | training=undisclosed'],
  ['deepseek-v32',
    'topology=same | input=same | position=new +rope | attention=new +dsa +mla -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['qwen35-397b',
    'topology=same | input=changed | position=new +rope | attention=new +gdn +gqa -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=undisclosed'],
  ['glm-5',
    'topology=same | input=same | position=new +rope | attention=new +dsa -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=undisclosed'],
  ['nemotron-3-super',
    'topology=new +ssm +gqa | input=same | position=undisclosed | attention=new +ssm +gqa -mha | residual=undisclosed | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['mistral-small-4',
    'topology=same | input=changed | position=new +rope | attention=new +mla -mha | residual=undisclosed | ffn=new +moe | decoding=changed | training=no-baseline'],
  ['gemma4-31b',
    'topology=same | input=changed | position=new +rope | attention=new +swa +gqa -mha | residual=undisclosed | ffn=same | decoding=same | training=undisclosed'],
  ['gemma4-26b',
    'topology=same | input=changed | position=new +rope | attention=new +swa +gqa -mha | residual=undisclosed | ffn=new +moe | decoding=same | training=undisclosed'],
  ['deepseek-v4-pro',
    'topology=same | input=same | position=new +rope | attention=new +csa +hca +swa -mha | residual=new +mhc | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['mistral-medium-35',
    'topology=same | input=changed | position=new +rope | attention=new +gqa -mha | residual=undisclosed | ffn=same | decoding=changed | training=no-baseline'],
  ['glm-52',
    'topology=same | input=same | position=new +rope | attention=new +dsa -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=undisclosed'],
  ['minimax-m3',
    'topology=same | input=changed | position=undisclosed | attention=new +msa -mha | residual=undisclosed | ffn=new +moe | decoding=same | training=undisclosed'],
  ['gemma4-12b',
    'topology=same | input=changed | position=new +rope | attention=new +swa +gqa -mha | residual=undisclosed | ffn=same | decoding=same | training=undisclosed'],
  ['kimi-k3',
    'topology=new +kda +mla | input=changed | position=new +kda +rope | attention=new +kda +mla -mha | residual=new +attnres | ffn=new +moe | decoding=undisclosed | training=no-baseline'],
  ['qwen38-flash-next',
    'topology=new +gdn +qsa | input=new +ngram | position=new +rope | attention=new +gdn +qsa -mha | residual=new +gr | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['qwen38-27b',
    'topology=new +gdn | input=changed | position=new +rope | attention=new +gdn +gqa -mha | residual=undisclosed | ffn=same | decoding=new +mtp | training=undisclosed'],
  ['glm-53-flash',
    'topology=new +state +dsa | input=changed | position=new +rope | attention=new +state +dsa +indexer -mha | residual=new +mhc | ffn=new +moe | decoding=same | training=no-baseline'],
  ['glm-53',
    'topology=same | input=same | position=new +rope | attention=new +dsa +indexer -mha | residual=changed | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['deepseek-v4-flash-vision-exp',
    'topology=same | input=changed | position=new +rope | attention=new +csa +hca +swa -mha | residual=new +mhc | ffn=new +moe | decoding=new +dspark | training=no-baseline'],
  ['deepseek-v41-flash',
    'topology=new +ced +kv-sharing | input=new +engram | position=new +rope | attention=new +csa2 +swa -mha | residual=new +mhc | ffn=new +moe | decoding=new +dspark | training=no-baseline'],
  ['nemotron-35-super-vl',
    'topology=new +ssm | input=changed | position=undisclosed | attention=new +ssm +gqa -mha | residual=undisclosed | ffn=new +moe | decoding=new +mtp | training=no-baseline'],
  ['deepseek-v41-flash-1017',
    'topology=new +ced | input=new +engram | position=new +rope | attention=new +csa2 +swa -mha | residual=new +mhc | ffn=new +moe | decoding=new +dspark | training=no-baseline'],
  ['minimax-m31-flash',
    'topology=same | input=changed | position=new +rope | attention=new +msa +indexer -mha | residual=undisclosed | ffn=new +moe | decoding=new +dspark | training=no-baseline'],
  ['mistral-large-4',
    'topology=same | input=changed | position=new +rope | attention=new +dsa +mla +indexer +kv-sharing -mha | residual=undisclosed | ffn=new +moe | decoding=new +dspark | training=no-baseline'],
  ['kimi-k31-pro',
    'topology=new +kda +dsa | input=changed | position=undisclosed | attention=new +kda +dsa +indexer -mha | residual=new +attnres | ffn=new +moe | decoding=undisclosed | training=no-baseline'],
  ['qwen4-35b-a3b',
    'topology=new +gdn +qsa | input=new +ngram | position=new +rope | attention=new +gdn +qsa -mha | residual=new +gr | ffn=new +moe | decoding=new +mtp | training=undisclosed'],
]

describe('axis diff · pinned tables', () => {
  it('covers every predecessor edge in the catalog exactly once', () => {
    const edges = ARCHITECTURE_MODELS.filter(m => m.predecessorId).map(m => m.id).sort()
    expect(PREDECESSOR_EDGES.map(e => e[0]).sort()).toEqual(edges)
    expect(edges).toHaveLength(17)
    expect(CLASSIC_ROWS.map(r => r[0]).sort()).toEqual(ARCHITECTURE_MODELS.map(m => m.id).sort())
  })

  it.each(PREDECESSOR_EDGES)('%s vs %s', (id, baseline, kind, badges, axes) => {
    const m = model(id)
    expect(m.predecessorId).toBe(baseline)
    expect(m.predecessorKind).toBe(kind)
    expect(format(diffModel(m, 'predecessor'))).toBe(axes)
    expect(headlineBadges(m).map(b => b.sign + b.text).join(' ')).toBe(badges)
  })

  it.each(CLASSIC_ROWS)('%s vs Classic Transformer', (id, axes) => {
    expect(format(diffModel(model(id), 'classic'))).toBe(axes)
  })
})

describe('axis diff · rules', () => {
  it('returns one row per axis, in axis order, for every model and baseline', () => {
    for (const m of ARCHITECTURE_MODELS) for (const kind of ['predecessor', 'classic'] as const) {
      expect(diffModel(m, kind).map(r => r.axis)).toEqual(ARCHITECTURE_AXES.map(a => a.id))
    }
  })

  it('does not report a change from label text alone', () => {
    // GLM-5.3 is labelled "DSA + IndexShare · inherited" and tags Sparse Indexer, but nothing changed in the stack.
    expect(row('glm-53', 'attention').status).toBe('same')
    expect(row('glm-53', 'attention').introducedTerms).toEqual([])
    expect(hasArchitectureChange(model('glm-53'))).toBe(false)
    expect(headlineBadges(model('glm-53'))).toEqual([])
    // The 1017 refresh drops a tag (Cross-layer KV Sharing) that its byte-identical config still implies.
    expect(row('deepseek-v41-flash-1017', 'topology')).toMatchObject({ status: 'same', removedTerms: [] })
    expect(hasArchitectureChange(model('deepseek-v41-flash-1017'))).toBe(false)
    // Different expert counts under the same MoE mechanism are "same".
    expect(row('qwen35-397b', 'ffn').status).toBe('same')
  })

  it('reports a real change that has no term of its own through an authored delta', () => {
    expect(row('glm-52', 'attention')).toMatchObject({ status: 'changed', introducedTerms: [], removedTerms: [] })
    expect(headlineBadges(model('glm-52'))).toEqual([{ sign: '~', text: 'IndexShare', axis: 'attention' }])
    expect(row('qwen38-27b', 'ffn')).toMatchObject({ status: 'changed', removedTerms: ['moe'] })
  })

  it('never claims a term was introduced on an axis the baseline did not disclose', () => {
    expect(row('glm-5', 'decoding')).toMatchObject({ status: 'no-baseline', introducedTerms: [] })
    expect(row('minimax-m31-flash', 'position')).toMatchObject({ status: 'no-baseline', introducedTerms: [] })
    for (const m of ARCHITECTURE_MODELS) for (const kind of ['predecessor', 'classic'] as const) for (const r of diffModel(m, kind)) {
      if (!r.change.disclosed) expect(r.status).toBe('undisclosed')
      if (r.status === 'undisclosed' || r.status === 'no-baseline' || r.status === 'same') { expect(r.introducedTerms).toEqual([]); expect(r.removedTerms).toEqual([]) }
      if (r.status === 'no-baseline' && kind === 'predecessor' && m.predecessorId) expect(r.baseline.disclosed).toBe(false)
    }
  })

  it('counts a term as introduced only when the baseline lists it on no axis', () => {
    // Kimi K3 tags MLA on its topology axis; Kimi K2 already has MLA on the attention axis.
    expect(row('kimi-k3', 'topology').introducedTerms).toEqual(['kda'])
    // Qwen3.8-27B tags GDN on topology; Qwen3.5 already has it.
    expect(row('qwen38-27b', 'topology').status).toBe('same')
  })

  it('applies an authored delta only against the default baseline', () => {
    const glm52 = model('glm-52')
    expect(defaultBaselineKind(glm52)).toBe('predecessor')
    expect(row('glm-52', 'attention', 'classic')).toMatchObject({ status: 'new', introducedTerms: ['dsa'], removedTerms: ['mha'], delta: undefined })
    expect(row('glm-52', 'attention', 'predecessor').delta?.badge).toBe('IndexShare')
    // Without a declared baseline kind nothing is assumed: plain term sets.
    expect(diffAxes(glm52, model('glm-5').changes).find(r => r.axis === 'attention')!.status).toBe('same')
    // A model with no predecessor falls back to the Classic Transformer.
    expect(defaultBaselineKind(model('llama3-70b'))).toBe('classic')
    expect(format(diffModel(model('llama3-70b'), 'predecessor'))).toBe(format(diffAxes(model('llama3-70b'), CLASSIC_BASELINE, { kind: 'classic' })))
  })

  it('keeps every authored delta attached to a real model and axis, with a note', () => {
    for (const [id, deltas] of Object.entries(AXIS_DELTAS)) {
      const m = getArchitectureModel(id)
      expect(m, id).toBeDefined()
      for (const [axis, delta] of Object.entries(deltas)) {
        const change = m!.changes.find(c => c.axis === axis)!
        expect(change.delta, `${id} · ${axis}`).toEqual(delta)
        expect(change.disclosed, `${id} · ${axis}: a delta on an undisclosed axis`).toBe(true)
        expect(delta!.note.length, `${id} · ${axis}`).toBeGreaterThan(6)
        for (const t of [...(delta!.introduced ?? []), ...(delta!.removed ?? [])]) expect(change.terms.concat(m!.changes.flatMap(c => c.terms))).toContain(t)
      }
    }
  })

  it('lists classic-equivalent labels that are actually in use', () => {
    const labels = new Set(ARCHITECTURE_MODELS.flatMap(m => m.changes.map(c => `${c.axis}|${c.label}`)))
    for (const [axis, list] of Object.entries(CLASSIC_SAME_LABELS)) for (const label of list!) expect(labels.has(`${axis}|${label}`), `${axis}: ${label}`).toBe(true)
  })
})

describe('headline terms', () => {
  it('returns at most two terms, attention first, and honours the story override', () => {
    for (const m of ARCHITECTURE_MODELS) {
      expect(headlineTerms(m).length).toBeLessThanOrEqual(MAX_HEADLINE)
      expect(headlineBadges(m).length).toBeLessThanOrEqual(MAX_HEADLINE)
      for (const t of headlineTerms(m)) expect(m.changes.some(c => c.terms.includes(t)), `${m.id}: ${t}`).toBe(true)
    }
    expect(headlineTerms(model('kimi-k3'))).toEqual(['kda', 'attnres']) // attention > residual
    expect(headlineTerms(model('qwen38-flash-next'))).toEqual(['qsa', 'gr'])
    expect(headlineTerms(model('deepseek-v41-flash'))).toEqual(['ced', 'csa2']) // story override
    expect(headlineTerms(model('llama3-70b'))).toEqual(['gqa', 'rope'])
    expect(headlineTerms(model('qwen4-35b-a3b'))).toEqual([])
  })

  it('shows "no architecture change" exactly for the models whose non-training axes all match', () => {
    const unchanged = ARCHITECTURE_MODELS.filter(m => !hasArchitectureChange(m)).map(m => m.id).sort()
    expect(unchanged).toEqual(['deepseek-v41-flash-1017', 'glm-53', 'qwen4-35b-a3b'])
    for (const id of unchanged) expect(headlineBadges(model(id))).toEqual([])
    for (const m of ARCHITECTURE_MODELS) if (hasArchitectureChange(m)) expect(headlineBadges(m).length, m.id).toBeGreaterThan(0)
  })

  it('summarises a diff with unique terms and per-status counts', () => {
    const summary = summarizeDiff(diffModel(model('deepseek-v4-pro')))
    expect(summary.introduced).toEqual(['csa', 'hca', 'swa', 'mhc'])
    expect(summary.removed).toEqual(['dsa', 'mla'])
    expect(summary.counts).toEqual({ new: 2, changed: 1, same: 5, undisclosed: 0, 'no-baseline': 0 })
    const all = (m: ArchitectureModel) => Object.values(summarizeDiff(diffModel(m)).counts).reduce((a, b) => a + b, 0)
    for (const m of ARCHITECTURE_MODELS) expect(all(m)).toBe(8)
  })
})

describe('termFirstSeen', () => {
  const seen = termFirstSeen()
  it('finds the earliest entries per term and keeps unordered ties together', () => {
    expect(seen.mla).toEqual({ modelIds: ['deepseek-v3'], released: '2024-12' })
    expect(seen.dsa?.modelIds).toEqual(['deepseek-v32'])
    expect(seen.gdn?.modelIds).toEqual(['qwen35-397b'])
    expect(seen.dspark?.modelIds).toEqual(['deepseek-v4-flash-vision-exp'])
    // Gemma 4 (April 2026, month precision) and DeepSeek-V4 (2026-04-24) cannot be ordered.
    expect(seen.swa?.modelIds.sort()).toEqual(['deepseek-v4-pro', 'gemma4-26b', 'gemma4-31b'])
    for (const [term, first] of Object.entries(seen)) for (const id of first!.modelIds) expect(model(id).changes.some(c => c.terms.includes(term as never)), `${term} · ${id}`).toBe(true)
  })
  it('flags the tags that older entries only describe in prose', () => {
    expect([...FIRST_SEEN_UNRELIABLE].sort()).toEqual(['indexer', 'kv-sharing', 'rope', 'state'])
  })
})

describe('generic reading hints', () => {
  it('gives every axis a reading hint and hides the helper boilerplate per model', () => {
    for (const axis of ARCHITECTURE_AXES) expect(axis.readingHint.length).toBeGreaterThan(10)
    expect(GENERIC_IMPLICATIONS.size).toBe(9)
    // Each boilerplate sentence really is boilerplate: it sits on several models.
    for (const text of GENERIC_IMPLICATIONS) expect(ARCHITECTURE_MODELS.filter(m => m.changes.some(c => c.implication === text)).length, text).toBeGreaterThanOrEqual(3)
    const llama = model('llama3-70b')
    expect(specificImplication(llama.changes.find(c => c.axis === 'position')!)).toBeNull()
    expect(specificImplication(llama.changes.find(c => c.axis === 'training')!)).toBe('评测提升包含训练规模和数据影响。')
    // Stored facts are untouched: the boilerplate is still on the entry.
    expect(llama.changes.find(c => c.axis === 'position')!.implication).toBe('长上下文范围仍以各 checkpoint 的配置和验证为准。')
    for (const m of ARCHITECTURE_MODELS) for (const c of m.changes) if (!c.disclosed) expect(specificImplication(c)).toBeNull()
  })
})
