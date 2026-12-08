import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../data/architectureTerms'
import { LESSON_CLOSING, LESSON_INTRO, LESSON_STEP_COPY, LESSON_TOKEN_NOTES, type LessonText } from '../../data/attentionLesson'
import { PHASES, STAGES, TOKENS } from './engine'
import { FAMILY_IDS, LESSON_FAMILIES, familyStep } from './families'
import { LESSON_FIXTURE } from './lesson'
import { CACHE_STEP_IDS, DEFAULT_LESSON_STATE, EVOLUTION_STEP_IDS, LESSON_CHAPTERS, LESSON_HEAD_COUNT, LESSON_LAB_LINK, LESSON_STEP_IDS, LESSON_TOKEN_COUNT, atStep, chapterOf, clampLessonState, isCacheStep, isChapterOneStep, isEvolutionStep, lessonPath, lessonProgress, nextLessonStep, readLessonState, stepPosition, writeLessonState, type LessonState } from './lessonSteps'
import { GUIDE_PARAMS, labHref, resolveAttentionRoute, switchMode } from './routeState'

const q = (query: string) => new URLSearchParams(query)
const state = (patch: Partial<LessonState> = {}): LessonState => ({ ...DEFAULT_LESSON_STATE, ...patch })

describe('lesson chapters', () => {
  it('chapter 1 has the seven steps, in teaching order', () => {
    const [first] = LESSON_CHAPTERS
    expect(first.id).toBe(1)
    expect(first.available).toBe(true)
    expect(first.steps.map(step => step.id)).toEqual(['tokens', 'qkv', 'score', 'mask', 'weights', 'output', 'heads'])
    expect(first.steps.map(step => step.id)).toEqual([...LESSON_STEP_IDS])
    // Chapter 1 has no step-specific params: its URLs are exactly what they were before chapters 2 and 3 existed.
    for (const step of first.steps) {
      expect(step.usesQuery, step.id).toBe(true)
      expect(step.number, step.id).toBeUndefined()
      expect(step.mechanisms, step.id).toBeUndefined()
    }
  })

  it('chapter 2 has five steps and chapter 3 an overview, the six families and a recap', () => {
    expect(LESSON_CHAPTERS.map(chapter => [chapter.id, chapter.available, chapter.steps.length])).toEqual([[1, true, 7], [2, true, 5], [3, true, 8]])
    const [, second, third] = LESSON_CHAPTERS
    expect(second.steps.map(step => step.id)).toEqual(['generate', 'recompute', 'prefill', 'cost', 'levers'])
    expect(second.steps.map(step => step.id)).toEqual([...CACHE_STEP_IDS])
    expect(third.steps.map(step => step.id)).toEqual(['overview', 'share', 'latent', 'window', 'sparse', 'summaries', 'state', 'recap'])
    expect(third.steps.map(step => step.id)).toEqual([...EVOLUTION_STEP_IDS])
    // Step ids are unique across the whole lesson, and each belongs to exactly one chapter.
    const ids = LESSON_CHAPTERS.flatMap(chapter => chapter.steps.map(step => step.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect([isChapterOneStep(id), isCacheStep(id), isEvolutionStep(id)].filter(Boolean), id).toHaveLength(1)
    for (const id of ids) expect(LESSON_CHAPTERS[stepPosition(id).lesson - 1].steps[stepPosition(id).step - 1].id).toBe(id)
  })

  it('every family step sits where families.ts says, with that family\'s mechanisms to choose from', () => {
    const third = LESSON_CHAPTERS[2]
    for (const family of LESSON_FAMILIES) {
      const step = third.steps[familyStep(family.id) - 1]
      expect(step.id).toBe(family.id)
      expect(step.mechanisms).toEqual(family.mechanisms)
      expect(step.defaultMechanism).toBe(family.defaultMechanism)
      expect(step.mechanisms).toContain(step.defaultMechanism)
      expect(step.usesQuery).toBe(true)
    }
    expect(FAMILY_IDS.map(familyStep)).toEqual([2, 3, 4, 5, 6, 7])
    // Only the two families with a recomputation knob have a number: the window size and the top-k.
    expect(third.steps.filter(step => step.number).map(step => [step.id, step.number])).toEqual([
      ['window', { min: 1, max: 6, default: 3 }],
      ['sparse', { min: 1, max: 6, default: 2 }],
    ])
    expect(LESSON_CHAPTERS[1].steps.filter(step => step.number).map(step => [step.id, step.number])).toEqual([['prefill', { min: 1, max: 5, default: 4 }]])
    // The token picker is hidden, not dead, where a picture does not depend on the query token.
    expect(LESSON_CHAPTERS.flatMap(chapter => chapter.steps).filter(step => !step.usesQuery).map(step => step.id)).toEqual(['prefill', 'cost', 'levers', 'recap'])
  })

  it('maps every step to a Lab stage and to at least one formula part', () => {
    const steps = LESSON_CHAPTERS[0].steps
    for (const step of steps) {
      expect(step.labStage, step.id).not.toBeNull()
      expect(STAGES, step.id).toContain(step.labStage!)
      expect(step.formula.length, step.id).toBeGreaterThan(0)
    }
    // Chapters 2 and 3: a Lab stage where one fits, null where the step is about no single stage.
    for (const step of LESSON_CHAPTERS.slice(1).flatMap(chapter => chapter.steps)) if (step.labStage !== null) expect(STAGES, step.id).toContain(step.labStage)
    expect(LESSON_CHAPTERS.slice(1).flatMap(chapter => chapter.steps).filter(step => step.labStage === null).map(step => step.id)).toEqual(['cost', 'levers', 'overview', 'state', 'recap'])
    expect(steps.map(step => step.labStage)).toEqual(['Project', 'Project', 'Score', 'Score', 'Score', 'Aggregate', 'Output'])
    // Lab stages appear in the Lab's own order.
    const order = steps.map(step => STAGES.indexOf(step.labStage!))
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('links into the Lab at a non-trivial frame: plain MHA, the Score stage of the last token', () => {
    expect(LESSON_LAB_LINK.mechanism).toBe('mha')
    expect(LESSON_LAB_LINK.frame).toBe((TOKENS.length - 1) * PHASES + STAGES.indexOf('Score'))
    expect(labHref(LESSON_LAB_LINK.mechanism, { frame: LESSON_LAB_LINK.frame })).toBe('/architecture?tab=attention&mode=lab&mechanism=mha&trace=2&frame=45')
  })

  it('defaults to chapter 1, step 1, the showcase token and head 0', () => {
    expect(DEFAULT_LESSON_STATE).toEqual({ lesson: 1, step: 1, q: 5, h: 0 })
    expect(LESSON_FIXTURE.tokens[DEFAULT_LESSON_STATE.q - 1]).toBe('它')
    expect(LESSON_TOKEN_COUNT).toBe(6)
    expect(LESSON_HEAD_COUNT).toBe(4)
  })

  it('falls back to chapter 1 for a chapter that does not exist', () => {
    expect(chapterOf(1).id).toBe(1)
    expect(chapterOf(2).id).toBe(2)
    expect(chapterOf(3).id).toBe(3)
    expect(chapterOf(0).id).toBe(1)
    expect(chapterOf(4).id).toBe(1)
    expect(chapterOf(99).id).toBe(1)
  })
})

describe('lesson copy', () => {
  const textOf = (text: LessonText) => text.map(part => (typeof part === 'string' ? part : part.text)).join('')
  const conceptsOf = (text: LessonText) => text.flatMap(part => (typeof part === 'string' ? [] : [part.concept]))

  it('has copy for every step and nothing else', () => {
    expect(Object.keys(LESSON_STEP_COPY).sort()).toEqual([...LESSON_STEP_IDS].sort())
    for (const id of LESSON_STEP_IDS) {
      const copy = LESSON_STEP_COPY[id]
      expect(copy.title.trim().length, id).toBeGreaterThan(3)
      expect(/[一-鿿]/.test(copy.title), `${id}: the heading is English`).toBe(false)
      expect(/[一-鿿]/.test(copy.chinese) || /token/.test(copy.chinese), id).toBe(true)
      expect(copy.rail.length, id).toBeLessThanOrEqual(10)
      expect(/[一-鿿]/.test(textOf(copy.explanation)), `${id}: the explanation is Chinese`).toBe(true)
      // 2–4 sentences, one idea.
      const sentences = textOf(copy.explanation).split('。').filter(sentence => sentence.trim()).length
      expect(sentences, id).toBeGreaterThanOrEqual(2)
      expect(sentences, id).toBeLessThanOrEqual(4)
      expect(copy.tryIt.endsWith('。'), id).toBe(true)
      expect(copy.shapes.length, id).toBeGreaterThan(0)
      expect(copy.realSize.endsWith('。'), id).toBe(true)
      expect(copy.labNote.endsWith('。'), id).toBe(true)
      expect(copy.recap.endsWith('。'), id).toBe(true)
    }
  })

  it('introduces each attention basic exactly once, through a known concept', () => {
    const used = LESSON_STEP_IDS.flatMap(id => conceptsOf(LESSON_STEP_COPY[id].explanation))
    expect([...used].sort()).toEqual(['attention-head', 'attention-weight', 'causal-mask', 'dot-product', 'key', 'query', 'softmax', 'value'])
    expect(new Set(used).size).toBe(used.length)
    for (const id of used) expect(CONCEPTS[id], id).toBeDefined()
  })

  it('states once that the numbers are teaching values', () => {
    expect(LESSON_INTRO.fidelityLabel).toBe('Teaching values, not model weights')
    expect(LESSON_INTRO.fidelity).toBe('教学数值，不是真实模型权重——数字是为了能手算而设计的，计算步骤和真实模型一样')
  })

  it('has a reading note for every token and a recap line for every step', () => {
    expect(LESSON_TOKEN_NOTES).toHaveLength(LESSON_FIXTURE.tokens.length)
    expect(LESSON_STEP_IDS.map(id => LESSON_STEP_COPY[id].recap)).toHaveLength(7)
    // The end of chapter 1 leads on to chapter 2 (it was a "coming soon" placeholder before chapter 2 was written).
    expect(LESSON_CLOSING.nextLabel).toBe('Next: why a KV cache')
    expect(Object.keys(LESSON_CLOSING)).not.toContain('nextStatus')
  })
})

describe('lesson state from the URL', () => {
  it.each<[string, string, Partial<LessonState>]>([
    ['the bare tab', 'tab=attention', {}],
    ['a step', 'tab=attention&lesson=1&step=3', { step: 3 }],
    ['every param', 'tab=attention&lesson=1&step=7&q=2&h=3', { step: 7, q: 2, h: 3 }],
    ['the last valid values', 'lesson=1&step=7&q=6&h=3', { step: 7, q: 6, h: 3 }],
    ['the first valid values', 'lesson=1&step=1&q=1&h=0', { q: 1 }],
    ['a step past the end is pulled back', 'lesson=1&step=99', { step: 7 }],
    ['step 0 is pulled up', 'lesson=1&step=0', { step: 1 }],
    ['a query token past the sentence', 'lesson=1&q=9', { q: 6 }],
    ['query token 0', 'lesson=1&q=0', { q: 1 }],
    ['a head past the last one', 'lesson=1&h=7', { h: 3 }],
    ['values that are not whole numbers fall back to the defaults', 'lesson=1&step=abc&q=2.5&h=1e1', {}],
    ['negative numbers are pulled up to the first value', 'lesson=1&step=-3&q=-1&h=-1', { q: 1 }],
    ['empty values', 'lesson=&step=&q=&h=', {}],
    ['chapter 2, with its step\'s own number at its default', 'lesson=2&step=3', { lesson: 2, step: 3, n: 4 }],
    ['chapter 2: a step past the end is pulled back to its last step', 'lesson=2&step=99', { lesson: 2, step: 5 }],
    ['chapter 2: the prompt length', 'lesson=2&step=3&n=2', { lesson: 2, step: 3, n: 2 }],
    ['chapter 2: a prompt length past the range is pulled back', 'lesson=2&step=3&n=9', { lesson: 2, step: 3, n: 5 }],
    ['chapter 2: a prompt length that is not a whole number falls back', 'lesson=2&step=3&n=2.5', { lesson: 2, step: 3, n: 4 }],
    ['chapter 2: n means nothing on a step without a number', 'lesson=2&step=1&n=3&m=gqa', { lesson: 2 }],
    ['chapter 3: the overview has neither m nor n', 'lesson=3&step=1&m=gqa&n=3', { lesson: 3 }],
    ['chapter 3: a family step selects its default mechanism', 'lesson=3&step=2', { lesson: 3, step: 2, m: 'gqa' }],
    ['chapter 3: a family step with a mechanism', 'lesson=3&step=2&m=mqa&q=3', { lesson: 3, step: 2, q: 3, m: 'mqa' }],
    ['chapter 3: the baseline can be selected in the share family', 'lesson=3&step=2&m=mha', { lesson: 3, step: 2, m: 'mha' }],
    ['chapter 3: a mechanism of another family falls back to the default', 'lesson=3&step=2&m=kda', { lesson: 3, step: 2, m: 'gqa' }],
    ['chapter 3: an unknown mechanism falls back to the default', 'lesson=3&step=5&m=nope', { lesson: 3, step: 5, m: 'dsa', n: 2 }],
    ['chapter 3: the window size', 'lesson=3&step=4&n=5', { lesson: 3, step: 4, m: 'swa', n: 5 }],
    ['chapter 3: window size 0 is pulled up', 'lesson=3&step=4&n=0', { lesson: 3, step: 4, m: 'swa', n: 1 }],
    ['chapter 3: top-k with a mechanism', 'lesson=3&step=5&m=msa&n=4', { lesson: 3, step: 5, m: 'msa', n: 4 }],
    ['chapter 3: the recap', 'lesson=3&step=8', { lesson: 3, step: 8 }],
    ['the Lab\'s `mechanism` is not the Guide\'s `m`', 'lesson=3&step=7&mechanism=kda', { lesson: 3, step: 7, m: 'gdn' }],
    ['a chapter that does not exist', 'lesson=42&step=2&q=1', { step: 2, q: 1 }],
    ['absurdly long numbers are not parsed', 'lesson=1&step=1234567', {}],
    ['Lab params are not the lesson\'s business', 'tab=attention&mechanism=kda&trace=2&frame=45&head=2', {}],
  ])('%s', (_name, query, expected) => {
    expect(readLessonState(q(query))).toEqual(state(expected))
  })

  it('clamps numbers as well as strings', () => {
    expect(clampLessonState({ lesson: 1, step: 4, q: 3, h: 2 })).toEqual({ lesson: 1, step: 4, q: 3, h: 2 })
    expect(clampLessonState({ step: 4.5, q: -2, h: 99 })).toEqual(state({ q: 1, h: 3 }))
    expect(clampLessonState({ step: '-4', q: '-2', h: '-1' })).toEqual(state({ q: 1 }))
    expect(clampLessonState({})).toEqual(DEFAULT_LESSON_STATE)
    expect(clampLessonState({ lesson: null, step: undefined })).toEqual(DEFAULT_LESSON_STATE)
  })

  it.each<[string, Partial<LessonState>, string, string]>([
    ['the first move away from the bare tab', { step: 2 }, 'tab=attention', 'tab=attention&lesson=1&step=2'],
    ['default q and h are left out', { step: 3, q: 5, h: 0 }, 'tab=attention&lesson=1&step=2&q=3&h=2', 'tab=attention&lesson=1&step=3'],
    ['a chosen query token and head', { step: 7, q: 2, h: 3 }, 'tab=attention', 'tab=attention&lesson=1&step=7&q=2&h=3'],
    ['other params are kept', { step: 4 }, 'tab=attention&mode=guide&from=kimi-k3', 'tab=attention&mode=guide&from=kimi-k3&lesson=1&step=4'],
    ['an out-of-range state is clamped before it is written', { step: 12, q: 0 }, 'tab=attention', 'tab=attention&lesson=1&step=7&q=1'],
    ['a chapter-2 step', { lesson: 2, step: 2 }, 'tab=attention&lesson=1&step=7', 'tab=attention&lesson=2&step=2'],
    ['the default prompt length is left out', { lesson: 2, step: 3, n: 4 }, 'tab=attention&lesson=2&step=3&n=2', 'tab=attention&lesson=2&step=3'],
    ['a chosen prompt length', { lesson: 2, step: 3, n: 2 }, 'tab=attention', 'tab=attention&lesson=2&step=3&n=2'],
    ['the default mechanism of a family is left out', { lesson: 3, step: 2, m: 'gqa' }, 'tab=attention&lesson=3&step=2&m=mqa', 'tab=attention&lesson=3&step=2'],
    ['a chosen mechanism', { lesson: 3, step: 2, m: 'mqa' }, 'tab=attention', 'tab=attention&lesson=3&step=2&m=mqa'],
    ['a mechanism and a number, after q', { lesson: 3, step: 5, q: 6, m: 'qsa', n: 3 }, 'tab=attention', 'tab=attention&lesson=3&step=5&q=6&m=qsa&n=3'],
    ['m and n do not survive on a step that has none', { lesson: 3, step: 1 }, 'tab=attention&lesson=3&step=5&m=qsa&n=3&from=kimi-k3', 'tab=attention&lesson=3&step=1&from=kimi-k3'],
    ['a mechanism of another family is not written', { lesson: 3, step: 7, m: 'dsa' }, 'tab=attention', 'tab=attention&lesson=3&step=7'],
  ])('writes %s', (_name, patch, from, expected) => {
    expect(writeLessonState(q(from), state(patch)).toString()).toBe(expected)
  })

  it('round-trips every state of chapters 2 and 3, in the tab\'s param order, and every written URL is a Guide URL', () => {
    for (const chapter of LESSON_CHAPTERS.slice(1)) for (let step = 1; step <= chapter.steps.length; step++) {
      const model = chapter.steps[step - 1]
      const mechanisms = model.mechanisms ?? [undefined]
      const numbers = model.number ? Array.from({ length: model.number.max - model.number.min + 1 }, (_, i) => model.number!.min + i) : [undefined]
      for (const m of mechanisms) for (const n of numbers) for (const token of [1, 5, 6]) {
        const s = clampLessonState({ lesson: chapter.id, step, q: token, m, n })
        expect(s.m, `${model.id} m`).toBe(m)
        expect(s.n, `${model.id} n`).toBe(n)
        const written = writeLessonState(q('tab=attention'), s)
        expect(readLessonState(written), written.toString()).toEqual(s)
        expect(resolveAttentionRoute(written).mode).toBe('guide')
        // Written in canonical order, so `switchMode` (which re-orders) leaves it alone apart from naming the mode.
        const keys = [...written.keys()]
        expect(keys).toEqual(['tab', ...GUIDE_PARAMS.filter(key => keys.includes(key))])
        expect(switchMode(written, 'guide').toString().replace('&mode=guide', '')).toBe(written.toString())
        expect(lessonPath(s)).toBe(`/architecture?${written.toString()}`)
      }
    }
    expect(lessonPath(clampLessonState({ lesson: 3, step: 5, m: 'msa' }), 'kimi-k3')).toBe('/architecture?tab=attention&lesson=3&step=5&m=msa&from=kimi-k3')
    expect(lessonPath(DEFAULT_LESSON_STATE, null)).toBe('/architecture?tab=attention&lesson=1&step=1')
    // Links inside the lesson pass the way back to the evolution tab along, after `from`.
    expect(lessonPath(clampLessonState({ lesson: 3, step: 4, n: 5 }), 'deepseek-v4-pro', 'model=deepseek-v4-pro&beat=shared-history')).toBe('/architecture?tab=attention&lesson=3&step=4&n=5&from=deepseek-v4-pro&back=model%3Ddeepseek-v4-pro%26beat%3Dshared-history')
    expect(lessonPath(DEFAULT_LESSON_STATE, null, null)).toBe('/architecture?tab=attention&lesson=1&step=1')
  })

  it('round-trips every state, and every written URL is a Guide URL', () => {
    for (let step = 1; step <= 7; step++) for (let token = 1; token <= 6; token++) for (let head = 0; head <= 3; head++) {
      const s = state({ step, q: token, h: head })
      const written = writeLessonState(q('tab=attention'), s)
      expect(readLessonState(written), JSON.stringify(s)).toEqual(s)
      expect(resolveAttentionRoute(written).mode).toBe('guide')
    }
  })

  it('does not mutate the params it writes into', () => {
    const params = q('tab=attention&lesson=1&step=2')
    writeLessonState(params, state({ step: 5, q: 1 }))
    expect(params.toString()).toBe('tab=attention&lesson=1&step=2')
  })
})

describe('moving between steps', () => {
  const walk = (from: LessonState, direction: -1 | 1, count: number) => {
    let s = from
    const seen = [`${s.lesson}.${s.step}`]
    for (let i = 0; i < count; i++) { s = nextLessonStep(s, direction); seen.push(`${s.lesson}.${s.step}`) }
    return seen
  }

  it('walks forward through all seven steps of chapter 1, on into chapters 2 and 3, and stops at the very end', () => {
    expect(walk(state(), 1, 22)).toEqual([
      '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7',
      '2.1', '2.2', '2.3', '2.4', '2.5',
      '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8',
      '3.8', '3.8', '3.8',
    ])
  })

  it('walks back across chapters to the last step of the previous one, and stops at the first step', () => {
    expect(walk(state({ step: 3 }), -1, 4)).toEqual(['1.3', '1.2', '1.1', '1.1', '1.1'])
    expect(walk(clampLessonState({ lesson: 3, step: 2 }), -1, 8)).toEqual(['3.2', '3.1', '2.5', '2.4', '2.3', '2.2', '2.1', '1.7', '1.6'])
  })

  it('returns the same object at either end of the whole lesson, and never touches q or h', () => {
    const first = state({ q: 2, h: 3 }), last = clampLessonState({ lesson: 3, step: 8, q: 2, h: 3 })
    expect(nextLessonStep(first, -1)).toBe(first)
    expect(nextLessonStep(last, 1)).toBe(last)
    expect(nextLessonStep(first, 1)).toEqual({ lesson: 1, step: 2, q: 2, h: 3 })
    expect(first.step).toBe(1)
    // Across a chapter boundary too.
    expect(nextLessonStep(state({ step: 7, q: 2, h: 3 }), 1)).toEqual({ lesson: 2, step: 1, q: 2, h: 3 })
    expect(nextLessonStep(clampLessonState({ lesson: 2, step: 1, q: 2, h: 3 }), -1)).toEqual({ lesson: 1, step: 7, q: 2, h: 3 })
  })

  it('a step\'s own m and n start at its defaults when it is entered, and are dropped when it is left', () => {
    const sparse = clampLessonState({ lesson: 3, step: 5, m: 'msa', n: 4, q: 3 })
    expect(sparse).toEqual({ lesson: 3, step: 5, q: 3, h: 0, m: 'msa', n: 4 })
    // → the summaries family: its own default mechanism, no number.
    expect(nextLessonStep(sparse, 1)).toEqual({ lesson: 3, step: 6, q: 3, h: 0, m: 'csa' })
    // ← the window family: its own mechanism and its default window.
    expect(nextLessonStep(sparse, -1)).toEqual({ lesson: 3, step: 4, q: 3, h: 0, m: 'swa', n: 3 })
    expect(atStep(sparse, 3, 1)).toEqual({ lesson: 3, step: 1, q: 3, h: 0 })
    expect(atStep(sparse, 2, 3)).toEqual({ lesson: 2, step: 3, q: 3, h: 0, n: 4 })
    expect(atStep(sparse, 1, 99)).toEqual({ lesson: 1, step: 7, q: 3, h: 0 })
  })

  it('reports progress for "Step 3 of 7"', () => {
    expect(lessonProgress(state({ step: 3 }))).toMatchObject({ position: 3, total: 7, isFirst: false, isLast: false })
    expect(lessonProgress(state({ step: 3 })).step.id).toBe('score')
    expect(lessonProgress(state())).toMatchObject({ position: 1, isFirst: true, isLast: false })
    expect(lessonProgress(state({ step: 7 }))).toMatchObject({ position: 7, isFirst: false, isLast: true })
    expect(lessonProgress(state({ step: 7 })).step.id).toBe('heads')
  })

  it('reports whether Prev / Next lead anywhere: only the two ends of the whole lesson are dead ends', () => {
    expect(lessonProgress(state())).toMatchObject({ hasPrev: false, hasNext: true })
    expect(lessonProgress(state({ step: 7 }))).toMatchObject({ isLast: true, hasPrev: true, hasNext: true })
    expect(lessonProgress(clampLessonState({ lesson: 2, step: 1 }))).toMatchObject({ position: 1, total: 5, isFirst: true, hasPrev: true, hasNext: true })
    expect(lessonProgress(clampLessonState({ lesson: 2, step: 5 }))).toMatchObject({ position: 5, total: 5, isLast: true, hasNext: true })
    expect(lessonProgress(clampLessonState({ lesson: 3, step: 8 }))).toMatchObject({ position: 8, total: 8, isLast: true, hasPrev: true, hasNext: false })
    expect(lessonProgress(clampLessonState({ lesson: 3, step: 4 })).step.id).toBe('window')
    for (const chapter of LESSON_CHAPTERS) for (let step = 1; step <= chapter.steps.length; step++) {
      const s = clampLessonState({ lesson: chapter.id, step })
      const progress = lessonProgress(s)
      expect(progress.hasNext, `${chapter.id}.${step}`).toBe(nextLessonStep(s, 1) !== s)
      expect(progress.hasPrev, `${chapter.id}.${step}`).toBe(nextLessonStep(s, -1) !== s)
    }
  })
})
