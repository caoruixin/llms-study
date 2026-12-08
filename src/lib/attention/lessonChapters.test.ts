// Copy guards for chapters 2 and 3 of the Guided lesson: structure, tone, and — above all — that what the lesson
// says about a mechanism stays inside what the audited data says (families, Lab fixture numbers, catalog numbers).
import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS } from '../../data/architectureModels'
import { CONCEPTS, MECHANISMS, TERMS } from '../../data/architectureTerms'
import { CAPTION_BASES } from '../../data/attentionCaptions'
import type { MechanismId } from '../../data/architectureTypes'
import { FAMILY_COPY, FAMILY_LABELS, LATENT_PATH, OVERVIEW_COPY, RECAP_COPY } from '../../data/attentionFamilies'
import { LESSON_CHAPTER_COPY, LESSON_STEP_COPY, LESSON_STEP_HEADINGS, chapterCopy, type LessonText } from '../../data/attentionLesson'
import { CACHE_CLOSING, CACHE_LABELS, CACHE_STEP_COPY, COST_LEVERS } from '../../data/attentionLesson2'
import { ATTENTION_THEORY } from '../../data/attentionTheory'
import { STORY_BEATS } from '../../data/evolutionStoryline'
import { EXAMPLE_CACHE_CONFIG } from './cacheCost'
import { WINDOW, buildAttentionTrace } from './engine'
import { BASELINE_MECHANISM, FAMILY_BASES, FAMILY_IDS, LESSON_FAMILIES, getFamily, type FamilyId } from './families'
import { decayOf, statsOf } from './familyStats'
import { kvCacheBytes, kvBytesPerToken } from './cacheCost'
import { formatBytes } from './format'
import { CACHE_STEP_IDS, EVOLUTION_STEP_IDS, LESSON_CHAPTERS } from './lessonSteps'
import { LAB_BLOCKS } from './lessonVariants'

const CJK = /[一-鿿]/
const textOf = (text: LessonText) => text.map(part => (typeof part === 'string' ? part : part.text)).join('')
const conceptsOf = (text: LessonText) => text.flatMap(part => (typeof part === 'string' ? [] : [part.concept]))
const sentences = (text: LessonText) => textOf(text).split('。').filter(sentence => sentence.trim()).length

/** Every string anywhere inside a value (objects, arrays, lesson text). */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(strings)
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings)
  return []
}

/** Mechanism acronyms that appear in a text as whole words (`CSA2` is not a mention of `CSA`). */
function mechanismsNamed(text: string): MechanismId[] {
  return MECHANISMS.filter(id => new RegExp(`(?<![A-Za-z0-9])${TERMS[id].short}(?![A-Za-z0-9])`).test(text))
}
const numbersIn = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? []

describe('chapters and headings', () => {
  it('titles all three chapters: English title, Chinese title, a plain lead', () => {
    expect(Object.keys(LESSON_CHAPTER_COPY)).toEqual(['1', '2', '3'])
    expect(LESSON_CHAPTERS.map(chapter => chapterCopy(chapter.id).title)).toEqual(['How one head computes attention', 'Why a KV cache', 'How attention evolved'])
    expect(LESSON_CHAPTERS.map(chapter => chapterCopy(chapter.id).chinese)).toEqual(['一个 Head 怎么算', '为什么需要 KV Cache', '注意力怎么演进'])
    for (const chapter of LESSON_CHAPTERS) {
      const copy = chapterCopy(chapter.id)
      expect(copy.eyebrow).toBe(`GUIDED LESSON · CHAPTER ${chapter.id}`)
      expect(CJK.test(copy.title), copy.title).toBe(false)
      expect(CJK.test(copy.chinese), copy.chinese).toBe(true)
      expect(copy.lead.endsWith('。'), copy.lead).toBe(true)
    }
    expect(chapterCopy(99)).toBe(LESSON_CHAPTER_COPY[1])
  })

  it('has a heading for every step of chapters 2 and 3 and for nothing else', () => {
    expect(Object.keys(LESSON_STEP_HEADINGS).sort()).toEqual([...CACHE_STEP_IDS, ...EVOLUTION_STEP_IDS].sort())
    const rails = new Set<string>()
    for (const [id, heading] of Object.entries(LESSON_STEP_HEADINGS)) {
      expect(heading.title.trim().length, id).toBeGreaterThan(3)
      expect(CJK.test(heading.title), `${id}: the heading is English`).toBe(false)
      expect(CJK.test(heading.chinese), `${id}: the gloss is Chinese`).toBe(true)
      expect(heading.rail.length, `${id}: rail label`).toBeLessThanOrEqual(10)
      expect(heading.labNote.endsWith('。'), id).toBe(true)
      rails.add(heading.rail)
    }
    expect(rails.size).toBe(Object.keys(LESSON_STEP_HEADINGS).length)
  })

  it('uses the brief\'s family titles', () => {
    expect(FAMILY_IDS.map(id => `${LESSON_STEP_HEADINGS[id].title} · ${LESSON_STEP_HEADINGS[id].chinese}`)).toEqual([
      'Share K/V across heads · 多个 Head 共用 K/V',
      'Store something smaller · 存得更小',
      'Keep only a window · 只留一段窗口',
      'Read only what matters · 只读选中的',
      'Compress and share history · 压缩并共享历史',
      'Replace the cache with a state · 用固定大小的状态代替缓存',
    ])
  })
})

describe('chapter 2 copy', () => {
  it('has a body for every step: 2–4 sentences, known concepts, complete lines', () => {
    expect(Object.keys(CACHE_STEP_COPY).sort()).toEqual([...CACHE_STEP_IDS].sort())
    for (const id of CACHE_STEP_IDS) {
      const copy = CACHE_STEP_COPY[id]
      expect(CJK.test(textOf(copy.explanation)), id).toBe(true)
      expect(sentences(copy.explanation), `${id}: sentences`).toBeGreaterThanOrEqual(2)
      expect(sentences(copy.explanation), `${id}: sentences`).toBeLessThanOrEqual(4)
      for (const concept of conceptsOf(copy.explanation)) expect(CONCEPTS[concept], `${id}: ${concept}`).toBeDefined()
      for (const line of [copy.tryIt, copy.realSize, copy.recap]) expect(line.endsWith('。'), `${id}: ${line}`).toBe(true)
      expect(copy.shapes.length, id).toBeGreaterThan(0)
    }
    // KV cache, prefill and decode are introduced here, once each, where they are first needed.
    expect(CACHE_STEP_IDS.flatMap(id => conceptsOf(CACHE_STEP_COPY[id].explanation))).toEqual(['kv-cache', 'prefill', 'decode'])
  })

  it('teaches the decode order the Lab shows: the new token\'s K/V are written first, then read — itself included', () => {
    const decode = textOf(CACHE_STEP_COPY.prefill.explanation)
    expect(decode).toContain('先把新 token 的 K/V 追加进缓存，再用它的 Q 去读缓存里全部的 K/V（包括它自己的）')
    // Nowhere does the lesson or a concept say the Q reads "what is already there" and the K/V are appended after.
    const all = [...strings(CACHE_STEP_COPY), ...strings(FAMILY_COPY), ...strings(LESSON_STEP_HEADINGS), ...strings(LESSON_STEP_COPY), CONCEPTS.decode.explanation, CONCEPTS['kv-cache'].explanation, CONCEPTS.prefill.explanation]
    for (const text of all) expect(/已有的 K\/V，再把|读.{0,12}再把自己的 K\/V 追加|再追加自己的/.test(text), text).toBe(false)
    expect(CONCEPTS.decode.explanation).toContain('先把它的 K/V 追加进缓存，再让它读取缓存（包括它自己刚写入的那一条）')
    // Consistent with step 1 of the same chapter: a token scores against itself too.
    expect(textOf(CACHE_STEP_COPY.generate.explanation)).toContain('它自己以及前面每个 token')
  })

  it('states the scope of "old K/V never change": a decoder whose every layer is causal', () => {
    expect(textOf(CACHE_STEP_COPY.recompute.explanation)).toContain('在每一层都是因果注意力的解码器里')
    expect(CACHE_STEP_COPY.recompute.recap).toContain('在每一层都是因果注意力的解码器里')
    expect(CACHE_LABELS.cacheValidNote).toContain('在每一层都是因果注意力的解码器里')
    // The one-layer demo says what it does and does not show.
    expect(CACHE_LABELS.cacheValidScope).toContain('这一课只有一层')
    expect(CACHE_LABELS.cacheValidScope).toContain('正是每一层的因果掩码保证了这一点')
  })

  it('names no mechanism: the 13 mechanisms are introduced in chapter 3', () => {
    const all = [...strings(CACHE_STEP_COPY), ...strings(COST_LEVERS), ...strings(CACHE_CLOSING), ...strings(CACHE_LABELS), ...CACHE_STEP_IDS.flatMap(id => strings(LESSON_STEP_HEADINGS[id]))]
    for (const text of all) expect(mechanismsNamed(text), text).toEqual([])
  })

  it('every cost lever points at the families that change it, and every family is reachable from a lever', () => {
    expect(COST_LEVERS.map(lever => lever.id)).toEqual(['tokens', 'layers', 'kvheads', 'entry', 'bytes', 'reads'])
    for (const lever of COST_LEVERS) {
      for (const family of lever.families) expect(FAMILY_IDS, lever.id).toContain(family)
      expect(lever.line.endsWith('。'), lever.id).toBe(true)
      expect(CJK.test(lever.symbol), lever.id).toBe(false)
    }
    expect(Object.fromEntries(COST_LEVERS.map(lever => [lever.id, lever.families]))).toEqual({
      tokens: ['window', 'summaries', 'state'],
      // Sharing one cache across layers — or layers that keep no per-token cache at all (state layers, window layers).
      layers: ['summaries', 'state', 'window'],
      // Fewer K/V sets: grouped heads, or one latent shared by every head.
      kvheads: ['share', 'latent'],
      entry: ['latent'],
      bytes: [],
      reads: ['sparse'],
    })
    // A window layer still stores K/V (for the last W tokens); only its growth stops. State layers store no per-token cache.
    const layersLine = COST_LEVERS.find(lever => lever.id === 'layers')!.line
    expect(layersLine).toContain('状态层只存一个固定大小的状态')
    expect(layersLine).toContain('窗口层只留最近 W 个 token 的 K/V')
    expect(layersLine).not.toContain('不存逐 token 的缓存')
    expect(COST_LEVERS.find(lever => lever.id === 'kvheads')!.line).toContain('latent')
    expect([...new Set(COST_LEVERS.flatMap(lever => lever.families))].sort()).toEqual([...FAMILY_IDS].sort())
    // Reading less is compute, not storage — the one family that does not shrink the cache.
    expect(COST_LEVERS.filter(lever => lever.kind === 'compute').map(lever => lever.families)).toEqual([['sparse']])
    expect(COST_LEVERS.find(lever => lever.id === 'reads')!.line).toContain('不是存储')
    // …and it stores an index on top: the same thing the sparse family step says.
    expect(COST_LEVERS.find(lever => lever.id === 'reads')!.line).toContain('多存一份小索引')
    for (const lever of COST_LEVERS.filter(item => item.kind === 'storage')) expect(lever.families, lever.id).not.toContain('sparse')
  })

  it('labels the worked example as an example and states its assumptions', () => {
    expect(CACHE_LABELS.example).toContain('Example configuration')
    expect(CACHE_LABELS.example).toContain('不是照某个模型的配置写的')
    expect(CACHE_LABELS.estimate).toContain('Theoretical estimate')
    expect(formatBytes(kvBytesPerToken(EXAMPLE_CACHE_CONFIG))).toBe('640 KiB')
    expect(formatBytes(kvCacheBytes(EXAMPLE_CACHE_CONFIG, 8192))).toBe('5 GiB')
    for (const value of [EXAMPLE_CACHE_CONFIG.layers, EXAMPLE_CACHE_CONFIG.kvHeads, EXAMPLE_CACHE_CONFIG.headDim]) expect(numbersIn(CACHE_LABELS.exampleNote)).toContain(String(value))
    expect(CACHE_LABELS.exampleNote).toContain('FP16')
    expect(CACHE_STEP_COPY.cost.realSize).toContain('不是照某个模型的配置写的')
    // The recap states the whole product, bytes included.
    expect(CACHE_STEP_COPY.cost.recap).toContain('× 2 × 每个数的字节数')
    // No catalog model is named anywhere in the chapter.
    const all = [...strings(CACHE_STEP_COPY), ...strings(CACHE_LABELS), ...strings(COST_LEVERS)].join('\n')
    for (const entry of ARCHITECTURE_MODELS) expect(all.includes(entry.name), entry.name).toBe(false)
  })
})

describe('chapter 3 copy', () => {
  it('has a body for every family: 2–4 sentences, four short lines, complete lines', () => {
    expect(Object.keys(FAMILY_COPY).sort()).toEqual([...FAMILY_IDS].sort())
    for (const id of FAMILY_IDS) {
      const copy = FAMILY_COPY[id]
      expect(sentences(copy.explanation), `${id}: sentences`).toBeGreaterThanOrEqual(2)
      expect(sentences(copy.explanation), `${id}: sentences`).toBeLessThanOrEqual(4)
      for (const concept of conceptsOf(copy.explanation)) expect(CONCEPTS[concept], `${id}: ${concept}`).toBeDefined()
      for (const line of [copy.same, copy.changes, copy.saves, copy.costs, copy.tryIt, copy.realSize, copy.recap, copy.formulaNote, copy.numbersNote]) {
        expect(line.endsWith('。'), `${id}: ${line}`).toBe(true)
        expect(CJK.test(line), `${id}: ${line}`).toBe(true)
      }
      for (const line of [copy.same, copy.changes, copy.saves, copy.costs]) expect(line.length, `${id}: keep it short — ${line}`).toBeLessThanOrEqual(90)
      expect(CJK.test(copy.change), `${id}: the map label is English`).toBe(false)
      expect(CJK.test(copy.changeChinese), id).toBe(true)
    }
    for (const copy of [OVERVIEW_COPY, RECAP_COPY]) {
      expect(sentences(copy.explanation)).toBeGreaterThanOrEqual(2)
      expect(sentences(copy.explanation)).toBeLessThanOrEqual(4)
      expect(copy.tryIt.endsWith('。')).toBe(true)
    }
    // New basics are linked where they are first used.
    expect(FAMILY_IDS.flatMap(id => conceptsOf(FAMILY_COPY[id].explanation))).toEqual(['latent', 'sliding-window', 'top-k', 'state-matrix'])
  })

  it('gives every mechanism of a family its own line, and no other mechanism one', () => {
    for (const family of LESSON_FAMILIES) {
      expect(Object.keys(FAMILY_COPY[family.id].mechanisms).sort(), family.id).toEqual([...family.mechanisms].sort())
      for (const id of family.mechanisms) {
        const line = FAMILY_COPY[family.id].mechanisms[id]!
        expect(line.endsWith('。'), `${id}: ${line}`).toBe(true)
        // A mechanism's own line speaks about that mechanism: it names no sibling — only, where it has one, the
        // mechanism its cache is built on (the Lab captions' own `CAPTION_BASES`).
        expect(mechanismsNamed(line).filter(named => named !== id), `${id}: ${line}`).toEqual(FAMILY_BASES[id] ? [FAMILY_BASES[id]] : [])
      }
    }
    expect(Object.values(FAMILY_COPY).flatMap(copy => Object.keys(copy.mechanisms)).sort()).toEqual([...MECHANISMS].sort())
  })

  it('a family\'s copy names only its own mechanisms, the chapter-1 baseline, and the base a member\'s cache is built on', () => {
    expect(FAMILY_BASES).toEqual(Object.fromEntries(Object.entries(CAPTION_BASES).map(([id, bases]) => [id, bases![0]])))
    for (const family of LESSON_FAMILIES) {
      const bases = family.mechanisms.flatMap(id => (FAMILY_BASES[id] ? [FAMILY_BASES[id]!] : []))
      // Only the sparse family builds on another family's cache.
      expect(bases.length > 0, family.id).toBe(family.id === 'sparse')
      const allowed = new Set<MechanismId>([...family.mechanisms, BASELINE_MECHANISM, ...bases])
      for (const text of [...strings(FAMILY_COPY[family.id]), ...strings(LESSON_STEP_HEADINGS[family.id])]) {
        for (const named of mechanismsNamed(text)) expect(allowed.has(named), `${family.id} names ${named}: ${text}`).toBe(true)
      }
    }
    // The overview, the recap and the latent read path speak about families, not about single mechanisms.
    for (const text of [...strings(OVERVIEW_COPY), ...strings(RECAP_COPY), ...strings(LATENT_PATH), ...strings(LESSON_STEP_HEADINGS.overview), ...strings(LESSON_STEP_HEADINGS.recap)]) expect(mechanismsNamed(text), text).toEqual([])
  })

  it('makes no claim of priority, in either language', () => {
    const all = [
      ...strings(FAMILY_COPY), ...strings(OVERVIEW_COPY), ...strings(RECAP_COPY), ...strings(FAMILY_LABELS), ...strings(LATENT_PATH),
      ...strings(CACHE_STEP_COPY), ...strings(COST_LEVERS), ...strings(CACHE_CLOSING), ...strings(CACHE_LABELS),
      ...strings(LESSON_STEP_HEADINGS), ...strings(LESSON_CHAPTER_COPY),
    ]
    expect(all.length).toBeGreaterThan(150)
    for (const text of all) {
      expect(/首创|第一个|最早|率先|首次|首个|开创|领先/.test(text), text).toBe(false)
      expect(/\b(first|earliest|pioneer\w*|invented|originat\w*)\b/i.test(text), text).toBe(false)
    }
  })

  it('says which families are recomputed on the lesson sentence and which are structure only', () => {
    for (const family of LESSON_FAMILIES) {
      const note = FAMILY_COPY[family.id].numbersNote
      if (family.numbers === 'recomputed') {
        expect(note, family.id).toMatch(/在这句话上(重新)?算的/)
      } else {
        expect(note, family.id).toContain('只画结构和存储的账，不在这句话上重算数字')
        expect(note, family.id).toContain('实验室里')
      }
    }
    // The two toys with a rule of their own say what the rule is and how a real model differs.
    expect(FAMILY_COPY.share.numbersNote).toContain('借用')
    expect(FAMILY_COPY.share.numbersNote).toContain('不代表真实模型的权重')
    expect(FAMILY_COPY.sparse.numbersNote).toContain('直接取 H0 分数最高的 k 个 token')
    expect(FAMILY_COPY.sparse.numbersNote).toContain('真实的索引器是另一个单独的小网络')
    // Reading less is not storing less — stated in the family that it is true of, and against the right yardstick:
    // each mechanism's own base cache (the table shows them below MHA only because that base is small).
    expect(FAMILY_COPY.sparse.costs).toContain('存储没有省')
    expect(FAMILY_COPY.sparse.costs).toContain('和它自己的底座比（DSA 的底座是 MLA，QSA / MSA 的底座是 GQA）')
    expect(FAMILY_COPY.sparse.costs).toContain('多了一份 Indexer K')
    expect(FAMILY_COPY.sparse.saves).toContain('省的是计算')
    // The indexer itself still scores the whole history: only the main attention reads less.
    expect(FAMILY_COPY.sparse.saves).toContain('索引器仍要给全部历史打分')
    expect(FAMILY_LABELS.baseNote).toContain('稀疏读取本身不省存储')
    expect(FAMILY_LABELS.baseNote).toContain('底座缓存本来就小')
    expect(FAMILY_COPY.sparse.mechanisms.dsa).toContain('主缓存和 MLA 一样')
    for (const id of ['qsa', 'msa'] as const) expect(FAMILY_COPY.sparse.mechanisms[id], id).toContain('主缓存和 GQA 一样')
    for (const [id, base] of Object.entries(FAMILY_BASES) as [MechanismId, MechanismId][]) expect(statsOf(id).growth.bytesPerToken, id).toBeGreaterThan(statsOf(base).growth.bytesPerToken)
    // A fixed state is described as not growing, never as costing nothing.
    expect(FAMILY_COPY.state.saves).toContain('不随上下文变长')
    expect(strings(FAMILY_COPY.state).join('')).not.toMatch(/0 字节|0 bytes|不占内存/)
  })

  it('quotes Lab fixture numbers that are the Lab engine\'s own', () => {
    expect(FAMILY_COPY.window.mechanisms.swa).toContain(`W = ${WINDOW}`)
    expect(FAMILY_COPY.window.realSize).toContain(`窗口是 ${WINDOW} 个 token`)
    expect(getFamily('window').mechanisms).toEqual(['swa'])
    expect(LESSON_CHAPTERS[2].steps.find(step => step.id === 'window')!.number!.default).toBe(WINDOW)
    // Top-2 in DSA: what the trace selects, and the default of the lesson's top-k slider.
    const dsa = buildAttentionTrace('dsa').steps.at(-1)!
    expect(dsa.indexes[0].selectedTokens).toHaveLength(2)
    expect(FAMILY_COPY.sparse.mechanisms.dsa).toContain('Top-2')
    expect(LESSON_CHAPTERS[2].steps.find(step => step.id === 'sparse')!.number!.default).toBe(2)
    expect(FAMILY_COPY.sparse.mechanisms.qsa).toContain(`${LAB_BLOCKS.qsa} 个 token 一块，选 1 块`)
    expect(buildAttentionTrace('qsa').steps.at(-1)!.indexes[0].selectedCandidates).toHaveLength(1)
    expect(FAMILY_COPY.sparse.mechanisms.msa).toContain(`${LAB_BLOCKS.msa} 个 token 一块`)
    expect(FAMILY_COPY.summaries.mechanisms.csa).toContain(`${LAB_BLOCKS.csa} 个 token 一条，选 1 条`)
    expect(buildAttentionTrace('csa').steps.at(-1)!.indexes[0].selectedCandidates).toHaveLength(1)
    expect(FAMILY_COPY.summaries.mechanisms.hca).toContain(`${LAB_BLOCKS.hca} 个 token 一条`)
    // HCA reads every summary BEFORE the current token's block — at the Lab's last token: 2 complete, 1 read.
    expect(FAMILY_COPY.summaries.mechanisms.hca).toContain('当前 token 所在那一块之前的摘要全部读')
    const hca = buildAttentionTrace('hca').steps.at(-1)!.heads[0].entries.filter(entry => entry.kind === 'summary')
    expect([hca.length, hca.filter(entry => entry.selected).length]).toEqual([2, 1])
    // CSA's index picks among the summaries before the current block too.
    expect(FAMILY_COPY.summaries.mechanisms.csa).toContain('在更早的摘要里挑着读')
    expect(FAMILY_COPY.summaries.realSize).toContain(`CSA 是 ${LAB_BLOCKS.csa} 个 token 一条摘要，HCA 是 ${LAB_BLOCKS.hca} 个，局部窗口都是 ${LAB_BLOCKS.window} 个 token`)
    expect(FAMILY_COPY.state.mechanisms.gdn).toContain(`α = ${decayOf('gdn')![0]}`)
    expect(new Set(decayOf('gdn')).size).toBe(1)
    expect(new Set(decayOf('kda')).size).toBeGreaterThan(1)
    // MLA in the Lab: 2 latent numbers + 2 position-key numbers per token, one row for all heads.
    expect(FAMILY_COPY.latent.mechanisms.mla).toContain('各 2 个数')
    expect(statsOf('mla').growth.elementsPerToken).toBe(2 + 2)
    // GQA in the Lab: two groups, H0·H1 and H2·H3.
    expect(FAMILY_COPY.share.mechanisms.gqa).toContain('2 组：H0·H1 和 H2·H3')
    expect(buildAttentionTrace('gqa').steps[0].heads.map(head => head.kvHead)).toEqual([0, 0, 1, 1])
    // The state family shows the audited update equations verbatim.
    for (const id of ['gdn', 'kda'] as const) expect(ATTENTION_THEORY[id].equation).toContain('O = S q')
  })

  it('quotes catalog numbers only as the evolution storyline already states them', () => {
    const beatFor: Partial<Record<FamilyId, string>> = { share: 'baseline', latent: 'kv-compress', sparse: 'sparse-read', state: 'fixed-state' }
    const quoting = FAMILY_IDS.filter(id => FAMILY_COPY[id].realSize.startsWith('目录里'))
    expect(quoting).toEqual(['share', 'latent', 'sparse', 'state'])
    for (const id of quoting) {
      const beat = STORY_BEATS.find(item => item.id === beatFor[id])!
      const told = `${beat.problem}${beat.idea}${beat.tradeoff}`
      const line = FAMILY_COPY[id].realSize
      // Every number in the line is a number the beat's text (itself checked against the catalog entries) states.
      for (const n of numbersIn(line)) expect(numbersIn(told), `${id}: ${n} in "${line}"`).toContain(n)
      // The model it names is one of that beat's exemplars.
      const named = ARCHITECTURE_MODELS.filter(entry => line.includes(entry.name) || (entry.mapLabel ? line.includes(entry.mapLabel) : false))
      expect(named.some(entry => beat.exemplarIds.includes(entry.id)), `${id}: ${line}`).toBe(true)
    }
    // The two families without a catalog line say that their numbers are the Lab's teaching values.
    for (const id of ['window', 'summaries'] as const) expect(FAMILY_COPY[id].realSize, id).toContain('实验室里')
  })

  it('labels the storage table as the Lab\'s teaching fixture', () => {
    expect(FAMILY_LABELS.statsNote).toContain('Lab teaching fixture')
    expect(FAMILY_LABELS.statsNote).toContain('不是任何真实模型的数字')
    expect(FAMILY_LABELS.statsLayerNote).toContain('CSA2')
    expect(OVERVIEW_COPY.realSize).toContain('不是任何真实模型的数字')
    expect(LATENT_PATH.map(stage => stage.id)).toEqual(['store', 'score', 'aggregate'])
  })
})
