import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../data/architectureTerms'
import { LESSON_CLOSING, LESSON_INTRO, LESSON_STEP_COPY, LESSON_TOKEN_NOTES, type LessonText } from '../../data/attentionLesson'
import { PHASES, STAGES, TOKENS } from './engine'
import { LESSON_FIXTURE } from './lesson'
import { DEFAULT_LESSON_STATE, LESSON_CHAPTERS, LESSON_HEAD_COUNT, LESSON_LAB_LINK, LESSON_STEP_IDS, LESSON_TOKEN_COUNT, chapterOf, clampLessonState, lessonProgress, nextLessonStep, readLessonState, writeLessonState, type LessonState } from './lessonSteps'
import { labHref, resolveAttentionRoute } from './routeState'

const q = (query: string) => new URLSearchParams(query)
const state = (patch: Partial<LessonState> = {}): LessonState => ({ ...DEFAULT_LESSON_STATE, ...patch })

describe('lesson chapters', () => {
  it('chapter 1 has the seven steps, in teaching order', () => {
    const [first, second] = LESSON_CHAPTERS
    expect(first.id).toBe(1)
    expect(first.available).toBe(true)
    expect(first.steps.map(step => step.id)).toEqual(['tokens', 'qkv', 'score', 'mask', 'weights', 'output', 'heads'])
    expect(first.steps.map(step => step.id)).toEqual([...LESSON_STEP_IDS])
    // Chapter 2 is announced, not written.
    expect(second).toEqual({ id: 2, available: false, steps: [] })
  })

  it('maps every step to a Lab stage and to at least one formula part', () => {
    const steps = LESSON_CHAPTERS[0].steps
    for (const step of steps) {
      expect(STAGES, step.id).toContain(step.labStage)
      expect(step.formula.length, step.id).toBeGreaterThan(0)
    }
    expect(steps.map(step => step.labStage)).toEqual(['Project', 'Project', 'Score', 'Score', 'Score', 'Aggregate', 'Output'])
    // Lab stages appear in the Lab's own order.
    const order = steps.map(step => STAGES.indexOf(step.labStage))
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

  it('falls back to chapter 1 for a chapter that is missing or not available', () => {
    expect(chapterOf(1).id).toBe(1)
    expect(chapterOf(2).id).toBe(1)
    expect(chapterOf(0).id).toBe(1)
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
    expect(LESSON_CLOSING.nextStatus).toBe('coming soon')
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
    ['a chapter that is not written yet', 'lesson=2&step=3', { step: 3 }],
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
  ])('writes %s', (_name, patch, from, expected) => {
    expect(writeLessonState(q(from), state(patch)).toString()).toBe(expected)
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
  it('walks forward through all seven steps and stops at the end', () => {
    let s = state()
    const seen = [s.step]
    for (let i = 0; i < 10; i++) { s = nextLessonStep(s, 1); seen.push(s.step) }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 7, 7, 7, 7])
  })

  it('walks back and stops at the first step', () => {
    let s = state({ step: 3 })
    const seen = [s.step]
    for (let i = 0; i < 4; i++) { s = nextLessonStep(s, -1); seen.push(s.step) }
    expect(seen).toEqual([3, 2, 1, 1, 1])
  })

  it('returns the same object at either end, and never touches q or h', () => {
    const first = state({ q: 2, h: 3 }), last = state({ step: 7, q: 2, h: 3 })
    expect(nextLessonStep(first, -1)).toBe(first)
    expect(nextLessonStep(last, 1)).toBe(last)
    expect(nextLessonStep(first, 1)).toEqual({ lesson: 1, step: 2, q: 2, h: 3 })
    expect(first.step).toBe(1)
  })

  it('reports progress for "Step 3 of 7"', () => {
    expect(lessonProgress(state({ step: 3 }))).toMatchObject({ position: 3, total: 7, isFirst: false, isLast: false })
    expect(lessonProgress(state({ step: 3 })).step.id).toBe('score')
    expect(lessonProgress(state())).toMatchObject({ position: 1, isFirst: true, isLast: false })
    expect(lessonProgress(state({ step: 7 }))).toMatchObject({ position: 7, isFirst: false, isLast: true })
    expect(lessonProgress(state({ step: 7 })).step.id).toBe('heads')
  })
})
