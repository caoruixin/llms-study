// Step model of the Guided lesson: which chapters and steps exist, what each highlights, and how a URL maps to a
// step. Pure: no React, no router. The copy lives in src/data/attentionLesson.ts (headings of every chapter, all of
// chapter 1), attentionLesson2.ts and attentionFamilies.ts (chapters 2 and 3, loaded with their lazy chunks).
import type { MechanismId } from '../../data/architectureTypes'
import type { STAGES } from './engine'
import { FAMILY_IDS, LESSON_FAMILIES, type FamilyId } from './families'
import { LESSON_FIXTURE } from './lesson'

/** Chapter 1 — how one head computes attention. */
export const LESSON_STEP_IDS = ['tokens', 'qkv', 'score', 'mask', 'weights', 'output', 'heads'] as const
export type LessonStepId = (typeof LESSON_STEP_IDS)[number]
/** Chapter 2 — why a KV cache. */
export const CACHE_STEP_IDS = ['generate', 'recompute', 'prefill', 'cost', 'levers'] as const
export type CacheStepId = (typeof CACHE_STEP_IDS)[number]
/** Chapter 3 — how attention evolved: an overview, one step per family (families.ts), a recap. */
export const EVOLUTION_STEP_IDS = ['overview', ...FAMILY_IDS, 'recap'] as const
export type EvolutionStepId = 'overview' | FamilyId | 'recap'
export type AnyLessonStepId = LessonStepId | CacheStepId | EvolutionStepId

/** A highlightable part of `Attention(Q,K,V) = softmax(QKᵀ/√d + mask) · V` (plus the multi-head line). */
export type FormulaPart = 'inputs' | 'q' | 'k' | 'v' | 'scale' | 'mask' | 'softmax' | 'sum' | 'multihead'
export type LabStage = (typeof STAGES)[number]

/** A step's own number, kept in the `n` URL param: prompt length, window size or top-k. */
export interface StepNumber {
  min: number
  max: number
  default: number
}

export interface LessonStepModel {
  id: AnyLessonStepId
  /** The formula parts this step is about; everything else in the strip is dimmed. May be empty. */
  formula: readonly FormulaPart[]
  /** The Lab stage where the same thing happens, so the Lab's vocabulary is pre-taught; null when no one stage fits. */
  labStage: LabStage | null
  /** Whether the step's picture depends on the query token (`q`). Where it does not, the token picker is not shown. */
  usesQuery: boolean
  /** Present on the steps that have a number of their own (`n`). */
  number?: StepNumber
  /** Present on the family steps of chapter 3: the mechanisms that can be selected there (`m`). */
  mechanisms?: readonly MechanismId[]
  defaultMechanism?: MechanismId
}

export interface LessonChapter {
  /** 1-based, as in the `lesson` URL param. */
  id: number
  /** False for a chapter that is announced but not written yet. */
  available: boolean
  steps: readonly LessonStepModel[]
}

export const LESSON_TOKEN_COUNT = LESSON_FIXTURE.tokens.length
export const LESSON_HEAD_COUNT = LESSON_FIXTURE.heads.length

const FAMILY_NUMBERS: Partial<Record<FamilyId, StepNumber>> = {
  // Window size W. 3 is the Lab's teaching window; with it 「它」 can no longer reach 「小猫」.
  window: { min: 1, max: LESSON_TOKEN_COUNT, default: 3 },
  // Top-k. 2 is the Lab's teaching Top-2.
  sparse: { min: 1, max: LESSON_TOKEN_COUNT, default: 2 },
}
const FAMILY_FORMULA: Record<FamilyId, readonly FormulaPart[]> = {
  share: ['k', 'v'],
  latent: ['k', 'v'],
  window: ['mask'],
  sparse: ['mask'],
  summaries: ['k', 'v'],
  state: [],
}
// The recurrent mechanisms name their stages differently (Decay, Predict, Write …), so the state family names its
// stage in its own note instead.
const FAMILY_LAB_STAGE: Record<FamilyId, LabStage | null> = {
  share: 'Prepare Memory',
  latent: 'Prepare Memory',
  window: 'Prepare Memory',
  sparse: 'Route',
  summaries: 'Prepare Memory',
  state: null,
}

export const LESSON_CHAPTERS: readonly LessonChapter[] = [
  {
    id: 1,
    available: true,
    steps: [
      { id: 'tokens', formula: ['inputs'], labStage: 'Project', usesQuery: true },
      { id: 'qkv', formula: ['q', 'k', 'v'], labStage: 'Project', usesQuery: true },
      { id: 'score', formula: ['q', 'k'], labStage: 'Score', usesQuery: true },
      { id: 'mask', formula: ['mask'], labStage: 'Score', usesQuery: true },
      { id: 'weights', formula: ['scale', 'softmax'], labStage: 'Score', usesQuery: true },
      { id: 'output', formula: ['sum', 'v'], labStage: 'Aggregate', usesQuery: true },
      { id: 'heads', formula: ['multihead'], labStage: 'Output', usesQuery: true },
    ],
  },
  {
    id: 2,
    available: true,
    steps: [
      { id: 'generate', formula: ['q', 'k', 'v'], labStage: 'Project', usesQuery: true },
      { id: 'recompute', formula: ['k', 'v'], labStage: 'Prepare Memory', usesQuery: true },
      // `n` is the prompt length: the first n tokens are prefilled in one pass, the rest decoded one at a time.
      { id: 'prefill', formula: ['mask'], labStage: 'Prepare Memory', usesQuery: false, number: { min: 1, max: LESSON_TOKEN_COUNT - 1, default: 4 } },
      { id: 'cost', formula: ['k', 'v'], labStage: null, usesQuery: false },
      { id: 'levers', formula: ['k', 'v'], labStage: null, usesQuery: false },
    ],
  },
  {
    id: 3,
    available: true,
    steps: [
      { id: 'overview', formula: ['k', 'v', 'softmax'], labStage: null, usesQuery: true },
      ...LESSON_FAMILIES.map((family): LessonStepModel => ({
        id: family.id,
        formula: FAMILY_FORMULA[family.id],
        labStage: FAMILY_LAB_STAGE[family.id],
        usesQuery: true,
        number: FAMILY_NUMBERS[family.id],
        mechanisms: family.mechanisms,
        defaultMechanism: family.defaultMechanism,
      })),
      { id: 'recap', formula: [], labStage: null, usesQuery: false },
    ],
  },
]

export function isChapterOneStep(id: AnyLessonStepId): id is LessonStepId {
  return (LESSON_STEP_IDS as readonly string[]).includes(id)
}
export function isCacheStep(id: AnyLessonStepId): id is CacheStepId {
  return (CACHE_STEP_IDS as readonly string[]).includes(id)
}
export function isEvolutionStep(id: AnyLessonStepId): id is EvolutionStepId {
  return (EVOLUTION_STEP_IDS as readonly string[]).includes(id)
}

/**
 * The Lab frame "Open this in the Lab" links to: the Score stage of the Lab's last token, where every earlier
 * token is visible. Restated here (the Guide does not load the Lab engine) and pinned to it by lessonSteps.test.ts.
 */
export const LESSON_LAB_LINK = { mechanism: 'mha', frame: 45 } as const

/** All 1-based except `h`, matching what the page prints: chapter 1, step 3, token t5, head H0. */
export interface LessonState {
  lesson: number
  step: number
  /** Query token, 1…6. */
  q: number
  /** Head, 0…3. */
  h: number
  /** The selected mechanism — present only on a step that declares `mechanisms`. */
  m?: MechanismId
  /** The step's own number — present only on a step that declares `number`. */
  n?: number
}

export const DEFAULT_LESSON_STATE: LessonState = { lesson: 1, step: 1, q: LESSON_FIXTURE.showcaseQuery + 1, h: 0 }

export function chapterOf(lesson: number): LessonChapter {
  return LESSON_CHAPTERS.find(chapter => chapter.id === lesson && chapter.available) ?? LESSON_CHAPTERS[0]
}

/** The 1-based step of `id` inside its chapter. */
export function stepPosition(id: AnyLessonStepId): { lesson: number; step: number } {
  for (const chapter of LESSON_CHAPTERS) {
    const index = chapter.steps.findIndex(step => step.id === id)
    if (index !== -1) return { lesson: chapter.id, step: index + 1 }
  }
  throw new Error(`Unknown lesson step ${id}`)
}

type RawValue = string | number | null | undefined
/** A whole number from a URL value, or null. `3`, `'3'`, `'-1'` → a number; `'3.5'`, `'abc'`, `''` → null. */
function parseWhole(value: RawValue): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null
  if (typeof value !== 'string' || !/^-?\d{1,6}$/.test(value)) return null
  return Number(value)
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/**
 * A valid state from whatever the URL holds. A value that is not a whole number falls back to the default; a
 * whole number outside the range is pulled to the nearest valid value (step=99 → the chapter's last step). A
 * chapter that does not exist falls back to chapter 1. `m` and `n` exist only on the steps that declare them: an
 * unknown mechanism (or one of another family) falls back to the step's default, and on every other step both are
 * left out of the state altogether.
 */
export function clampLessonState(raw: Partial<Record<keyof LessonState, RawValue>>): LessonState {
  const requested = parseWhole(raw.lesson)
  const chapter = requested === null ? LESSON_CHAPTERS[0] : chapterOf(requested)
  const pick = (value: RawValue, fallback: number, min: number, max: number) => {
    const parsed = parseWhole(value)
    return parsed === null ? fallback : clamp(parsed, min, max)
  }
  const step = pick(raw.step, DEFAULT_LESSON_STATE.step, 1, chapter.steps.length)
  const model = chapter.steps[step - 1]
  const state: LessonState = {
    lesson: chapter.id,
    step,
    q: pick(raw.q, DEFAULT_LESSON_STATE.q, 1, LESSON_TOKEN_COUNT),
    h: pick(raw.h, DEFAULT_LESSON_STATE.h, 0, LESSON_HEAD_COUNT - 1),
  }
  if (model.mechanisms && model.defaultMechanism) state.m = model.mechanisms.find(id => id === raw.m) ?? model.defaultMechanism
  if (model.number) state.n = pick(raw.n, model.number.default, model.number.min, model.number.max)
  return state
}

export function readLessonState(params: URLSearchParams): LessonState {
  return clampLessonState({ lesson: params.get('lesson'), step: params.get('step'), q: params.get('q'), h: params.get('h'), m: params.get('m'), n: params.get('n') })
}

/**
 * Writes a state into a copy of `params`. `lesson` and `step` are always written (`lesson` is what marks a Guide
 * URL); `q`, `h`, `m` and `n` only when they differ from the default, so the common links stay short. `m` and `n`
 * are removed on a step that does not use them. Other params are kept.
 */
export function writeLessonState(params: URLSearchParams, state: LessonState): URLSearchParams {
  const next = new URLSearchParams(params)
  const valid = clampLessonState(state)
  const model = chapterOf(valid.lesson).steps[valid.step - 1]
  next.set('lesson', String(valid.lesson))
  next.set('step', String(valid.step))
  if (valid.q === DEFAULT_LESSON_STATE.q) next.delete('q')
  else next.set('q', String(valid.q))
  if (valid.h === DEFAULT_LESSON_STATE.h) next.delete('h')
  else next.set('h', String(valid.h))
  if (valid.m === undefined || valid.m === model.defaultMechanism) next.delete('m')
  else next.set('m', valid.m)
  if (valid.n === undefined || valid.n === model.number?.default) next.delete('n')
  else next.set('n', String(valid.n))
  return next
}

/**
 * Router path (inside the HashRouter) of a lesson state. `from` (the catalog model a link came from) and `back`
 * (the evolution state to return to) are context only: links inside the lesson pass them along unchanged.
 */
export function lessonPath(state: LessonState, from?: string | null, back?: string | null): string {
  const params = writeLessonState(new URLSearchParams('tab=attention'), state)
  if (from) params.set('from', from)
  if (back) params.set('back', back)
  return `/architecture?${params.toString()}`
}

/** The state at another step: the query token and head carry over, the step's own `m` / `n` start at its defaults. */
export function atStep(state: LessonState, lesson: number, step: number): LessonState {
  return clampLessonState({ lesson, step, q: state.q, h: state.h })
}

/**
 * The state one step back (-1) or forward (+1). Past the last step of a chapter comes the first step of the next
 * chapter; before the first step, the last step of the previous one. At either end of the whole lesson the same
 * state object is returned.
 */
export function nextLessonStep(state: LessonState, direction: -1 | 1): LessonState {
  const chapter = chapterOf(state.lesson)
  const total = chapter.steps.length
  const current = clamp(state.step, 1, total)
  const step = current + direction
  if (step >= 1 && step <= total) return atStep(state, chapter.id, step)
  const neighbour = LESSON_CHAPTERS[LESSON_CHAPTERS.indexOf(chapter) + direction]
  if (!neighbour?.available) return state
  return atStep(state, neighbour.id, direction === 1 ? 1 : neighbour.steps.length)
}

export interface LessonProgress {
  chapter: LessonChapter
  step: LessonStepModel
  /** 1-based position and count inside the chapter, for "Step 3 of 7". */
  position: number
  total: number
  /** First / last step of the CHAPTER. */
  isFirst: boolean
  isLast: boolean
  /** Whether Prev / Next lead anywhere: false only at the two ends of the whole lesson. */
  hasPrev: boolean
  hasNext: boolean
}

export function lessonProgress(state: LessonState): LessonProgress {
  const chapter = chapterOf(state.lesson)
  const total = chapter.steps.length
  const position = clamp(state.step, 1, total)
  const index = LESSON_CHAPTERS.indexOf(chapter)
  const isFirst = position === 1, isLast = position === total
  return {
    chapter,
    step: chapter.steps[position - 1],
    position,
    total,
    isFirst,
    isLast,
    hasPrev: !isFirst || Boolean(LESSON_CHAPTERS[index - 1]?.available),
    hasNext: !isLast || Boolean(LESSON_CHAPTERS[index + 1]?.available),
  }
}
